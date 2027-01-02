import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';

import { load } from 'js-yaml';

/**
 * As jornadas do Maestro só rodam no GitHub Actions (decisão 156). Este teste pega antes o que
 * quebraria lá sem precisar do emulador: arquivo que não abre, subfluxo que não existe, `id` que
 * nenhuma tela tem e texto que o app não mostra.
 */
const ROOT = join(__dirname, '..', '..');
const MAESTRO = join(ROOT, '.maestro');

function walk(dir: string, keep: (name: string) => boolean): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return walk(path, keep);
    return keep(entry.name) ? [path] : [];
  });
}

const flowFiles = walk(MAESTRO, (name) => name.endsWith('.yaml') && name !== 'config.yaml');
const journeys = flowFiles.filter((f) => !relative(MAESTRO, f).includes('/'));
const source = [join(ROOT, 'src'), join(ROOT, 'app')]
  .flatMap((dir) => walk(dir, (name) => /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name)))
  .map((f) => readFileSync(f, 'utf8'))
  .join('\n');

/** Os comandos de um fluxo (a parte depois do `---`). */
function commandsOf(file: string): unknown[] {
  const docs: unknown[] = [];
  const text = readFileSync(file, 'utf8');
  for (const part of text.split(/^---$/m)) docs.push(load(part));
  const commands = docs.at(-1);
  if (!Array.isArray(commands)) throw new Error(`${relative(ROOT, file)} sem lista de comandos`);
  return commands;
}

type Found = { file: string; id?: string; text?: string; flow?: string };

/** Todo `id`, texto e subfluxo citado, em qualquer profundidade (repeat, runFlow, when…). */
function references(file: string): Found[] {
  const found: Found[] = [];
  const visit = (value: unknown, key?: string) => {
    if (typeof value === 'string') {
      if (key === 'id') found.push({ file, id: value });
      else if (key === 'text' || key === 'visible' || key === 'notVisible')
        found.push({ file, text: value });
      else if (key === 'tapOn' || key === 'assertVisible' || key === 'assertNotVisible')
        found.push({ file, text: value });
      else if (key === 'file') found.push({ file, flow: value });
      else if (key === 'runFlow') found.push({ file, flow: value });
      return;
    }
    if (Array.isArray(value)) return value.forEach((item) => visit(item));
    if (value && typeof value === 'object') {
      for (const [k, v] of Object.entries(value)) {
        if (k === 'env' || k === 'true' || k === 'evalScript' || k === 'inputText') continue;
        visit(v, k);
      }
    }
  };
  visit(commandsOf(file));
  return found;
}

const all = flowFiles.flatMap(references);

// Os valores que as jornadas passam em `env` (TEMPLATE, QUESTION…), para trocar `${VAR}` no id.
const envValues = new Map<string, Set<string>>();
for (const file of flowFiles) {
  const visit = (value: unknown, key?: string) => {
    if (Array.isArray(value)) return value.forEach((item) => visit(item));
    if (!value || typeof value !== 'object') return;
    for (const [k, v] of Object.entries(value)) {
      if (key === 'env' && typeof v === 'string') {
        envValues.set(k, (envValues.get(k) ?? new Set()).add(v));
      } else visit(v, k);
    }
  };
  readFileSync(file, 'utf8')
    .split(/^---$/m)
    .forEach((part) => visit(load(part)));
}

// Os `testID` do código viram padrões: `a-${x}-b` → /^a-[^-]+-b$/. Um trecho variável não tem
// hífen, para `workout-day-0-exercise-0-name` não passar por `workout-day-${n}`.
const literalIds = [...source.matchAll(/testID(?:Prefix)?[=:]\s*["']([^"']+)["']/g)].map(
  (m) => m[1]!,
);
const templateIds = [
  ...source.matchAll(/(?:testID(?:Prefix)?=\{\s*|const testID = |testID: )`([^`]+)`/g),
].map((m) => m[1]!);
const PLACEHOLDER = /\$\{[^}]+\}/g;
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const toRegex = (t: string) => new RegExp(`^${t.split(PLACEHOLDER).map(escape).join('[^-]+')}$`);
const wholeTemplates = templateIds.filter((t) => !t.startsWith('${')).map(toRegex);
// Um componente acrescenta um sufixo ao testID que recebe: `${testID}-discard`, `${testID}-${v}`.
const suffixTemplates = templateIds
  .filter((t) => t.startsWith('${'))
  .map((t) => t.replace(/^\$\{[^}]+\}/, ''));
const namedSuffixes = suffixTemplates
  .filter((t) => /[a-z]/i.test(t.replace(PLACEHOLDER, '')))
  .map(toRegex);
const valueSuffix = suffixTemplates.some((t) => t.replace(PLACEHOLDER, '') === '-');
// `${testID}-${option.value}`: o valor precisa existir entre aspas no código ou no catálogo.
const catalog = readFileSync(join(ROOT, 'src', 'data', 'local', 'catalog.json'), 'utf8');
const quoted = new Set(
  [...`${source}\n${catalog}`.matchAll(/['"]([A-Za-z0-9_-]+)['"]/g)].map((m) => m[1]!),
);

const isWhole = (s: string) => literalIds.includes(s) || wholeTemplates.some((r) => r.test(s));

/**
 * Um nível de composição: um testID inteiro mais um sufixo de componente. `workout-day-0-add`
 * passa; `workout-day-0-exercise-0-name` não, porque `workout-day-0-exercise-0` já é composto.
 */
function composed(s: string): boolean {
  if (isWhole(s)) return true;
  for (let i = s.indexOf('-', 1); i > 0; i = s.indexOf('-', i + 1)) {
    const base = s.slice(0, i);
    if (!isWhole(base)) continue;
    const rest = s.slice(i);
    if (namedSuffixes.some((r) => r.test(rest))) return true;
    const value = rest.slice(1);
    if (valueSuffix && (/^\d+$/.test(value) || quoted.has(value))) return true;
  }
  return false;
}

/** As formas concretas do id: cada `${VAR}` vira um valor passado em `env`; `.*`, um trecho. */
function expand(id: string): string[] {
  const match = /\$\{([A-Z_]+)\}/.exec(id);
  if (!match) return [id.replace(/\.\*/g, 'x')];
  const values = [...(envValues.get(match[1]!) ?? [])];
  if (values.length === 0) throw new Error(`${id}: ${match[1]} sem valor em nenhum env`);
  return values.flatMap((v) => expand(id.replace(match[0], v)));
}

/** O id da jornada existe quando toda forma concreta dele existe. */
function idExists(id: string): boolean {
  return expand(id).every(composed);
}

/**
 * Texto: com `.*`, o trecho sem o curinga precisa existir no código ou no catálogo (nomes dos
 * exercícios); sem, o texto inteiro.
 */
function textExists(text: string): boolean {
  const plain = text.replace(/\$\{[^}]+\}/g, '').replace(/\.\*/g, '');
  if (plain.trim() === '') return true;
  return source.includes(plain) || catalog.includes(`"${plain}"`);
}

describe('jornadas do Maestro', () => {
  it('E2E-01 a E2E-05: há uma jornada por código, com appId do app', () => {
    const app = JSON.parse(readFileSync(join(ROOT, 'app.json'), 'utf8')) as {
      expo: { android: { package: string } };
    };
    const names = journeys.map((f) => {
      const header = load(readFileSync(f, 'utf8').split(/^---$/m)[0]!) as {
        appId: string;
        name: string;
      };
      expect(header.appId).toBe(app.expo.android.package);
      return header.name.slice(0, 'E2E-0X'.length);
    });
    expect(names.sort()).toEqual(['E2E-01', 'E2E-02', 'E2E-03', 'E2E-04', 'E2E-05']);
  });

  it('E2E-01: só a jornada 1 roda na branch principal (tag main, decisão 156)', () => {
    const tagged = journeys.filter((f) => /^tags:\n\s+- main$/m.test(readFileSync(f, 'utf8')));
    expect(tagged.map((f) => relative(MAESTRO, f))).toEqual(['01-academia-evolucao.yaml']);
  });

  it('E2E-01 a E2E-05: todo subfluxo citado existe', () => {
    const missing = all
      .filter((r) => r.flow)
      .filter((r) => !flowFiles.includes(join(r.file, '..', r.flow!)))
      .map((r) => `${relative(ROOT, r.file)} → ${r.flow}`);
    expect(missing).toEqual([]);
  });

  it('E2E-01 a E2E-05: todo id usado existe como testID numa tela', () => {
    const missing = all
      .filter((r) => r.id !== undefined && !idExists(r.id))
      .map((r) => `${relative(ROOT, r.file)}: ${r.id}`);
    expect(missing).toEqual([]);
  });

  it('E2E-01 a E2E-05: todo texto procurado aparece no código do app', () => {
    const missing = all
      .filter((r) => r.text !== undefined && !textExists(r.text))
      .map((r) => `${relative(ROOT, r.file)}: ${r.text}`);
    expect(missing).toEqual([]);
  });
});
