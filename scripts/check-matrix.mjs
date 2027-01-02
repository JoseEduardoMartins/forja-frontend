// Confere a matriz de testes (docs/test-matrix.md) contra os dois repositórios. Uma regra só está
// coberta quando há um teste que falha se ela for quebrada; aqui se confere o que dá para conferir
// sem rodar nada: o resumo bate com as linhas, cada regra aparece uma vez, cada regra coberta
// aponta arquivos que existem e que trazem o código dela, e cada teste traz o código de uma regra
// da matriz, e a revisão de aceite (docs/aceite.md) só diz "Atendido" com as regras cobertas.
//
// Uso: node scripts/check-matrix.mjs [pasta do forja-frontend] [pasta do forja-backend]
// Sem pastas: este repositório e FORJA_BACKEND_DIR ou ../forja-backend.
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const STATUSES = ['coberto', 'falta teste', 'aguarda implementação', 'regra ambígua'];
const RULE_ROW = /^\|\s*([A-Z][A-Z0-9]*-\d+)\s*\|/;
const CODE = /\b([A-Z][A-Z0-9]*-\d+)\b/g;
const TEST_FILE = /\.test\.(ts|tsx|mjs)$/;
// Chamadas no começo da linha: `it(`, `test(`, `it.each(...)(` e o fim de um `it.each([` em várias
// linhas (`])(`). Um `it(` dentro de uma string, como nos exemplos do teste deste script, não conta.
const TEST_TITLE =
  /^[ \t]*(?:(?:it|test)(?:\.each\([^)]*\))?|\]\))\(\s*(['"`])((?:(?!\1)[\s\S])*)\1/gm;

const cells = (line) =>
  line
    .trim()
    .replace(/^\||\|$/g, '')
    .split('|')
    .map((c) => c.trim());

/** As linhas de regra (as que terminam numa situação), com a seção e o arquivo padrão dela. */
export function parseMatrix(text) {
  const rows = [];
  let summary = null;
  let defaultFiles = [];
  let inSummary = false;
  for (const [index, line] of text.split('\n').entries()) {
    if (/^#{2,3} /.test(line)) {
      defaultFiles = [];
      inSummary = /^## Resumo\b/.test(line);
      if (inSummary) summary = {};
      continue;
    }
    const fallback = /^Arquivo de todos, salvo indicação: (.*)$/.exec(line);
    if (fallback) {
      defaultFiles = [...fallback[1].matchAll(/`((?:fe|be)\/[^`]+)`/g)].map((m) => m[1]);
      continue;
    }
    if (inSummary && line.startsWith('|')) {
      const [label, value] = cells(line).map((c) => c.replace(/\*/g, ''));
      if (STATUSES.includes(label) || label === 'total') summary[label] = Number(value);
      continue;
    }
    const rule = RULE_ROW.exec(line);
    if (!rule) continue;
    const row = cells(line);
    const status = row.at(-1);
    if (!STATUSES.includes(status)) continue;
    const files = [...line.matchAll(/`((?:fe|be)\/[^`]+)`/g)].map((m) => m[1]);
    rows.push({
      code: rule[1],
      status,
      line: index + 1,
      files: files.length > 0 ? files : defaultFiles,
    });
  }
  return { rows, summary };
}

function listFiles(root) {
  const git = spawnSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], {
    cwd: root,
    encoding: 'utf8',
  });
  if (git.status === 0) return git.stdout.split('\n').filter(Boolean);
  const out = [];
  const walk = (dir) => {
    for (const name of readdirSync(join(root, dir))) {
      if (['node_modules', '.git', 'ios', 'android'].includes(name)) continue;
      const rel = dir ? `${dir}/${name}` : name;
      if (statSync(join(root, rel)).isDirectory()) walk(rel);
      else out.push(rel);
    }
  };
  walk('');
  return out;
}

function contentsOf(root, rel, allFiles) {
  const full = join(root, rel);
  if (!existsSync(full)) return null;
  if (!statSync(full).isDirectory()) return readFileSync(full, 'utf8');
  const prefix = rel.replace(/\/$/, '') + '/';
  return allFiles
    .filter((f) => f.startsWith(prefix))
    .map((f) => readFileSync(join(root, f), 'utf8'))
    .join('\n');
}

const mentions = (text, code) => new RegExp(`(?<![A-Z0-9-])${code}(?!\\d)`).test(text);

/** Os títulos dos testes (it/test) de um repositório, com o arquivo. */
export function testTitles(root, files) {
  const titles = [];
  for (const file of files.filter((f) => TEST_FILE.test(f))) {
    const text = readFileSync(join(root, file), 'utf8');
    for (const m of text.matchAll(TEST_TITLE)) titles.push({ file, title: m[2] });
  }
  return titles;
}

/** Devolve a lista de problemas; vazia quando a matriz está de acordo com os repositórios. */
export function checkMatrix({ frontendDir, backendDir }) {
  const problems = [];
  const repos = { fe: frontendDir, be: backendDir };
  const files = { fe: listFiles(frontendDir), be: listFiles(backendDir) };
  const { rows, summary } = parseMatrix(
    readFileSync(join(frontendDir, 'docs', 'test-matrix.md'), 'utf8'),
  );

  // MAT-01: o resumo conta as linhas de cada situação.
  if (!summary) problems.push('MAT-01: a matriz não tem a seção "Resumo"');
  else {
    for (const status of STATUSES) {
      const counted = rows.filter((r) => r.status === status).length;
      if (summary[status] !== counted) {
        problems.push(
          `MAT-01: o resumo diz ${summary[status]} "${status}", a matriz tem ${counted}`,
        );
      }
    }
    if (summary.total !== rows.length) {
      problems.push(`MAT-01: o resumo diz ${summary.total} no total, a matriz tem ${rows.length}`);
    }
  }

  // MAT-02: cada regra aparece uma vez.
  const seen = new Map();
  for (const row of rows) {
    if (seen.has(row.code)) {
      problems.push(`MAT-02: ${row.code} aparece nas linhas ${seen.get(row.code)} e ${row.line}`);
    } else seen.set(row.code, row.line);
  }

  // MAT-03 e MAT-04: regra coberta aponta arquivos que existem e um deles traz o código.
  for (const row of rows.filter((r) => r.status === 'coberto')) {
    if (row.files.length === 0) {
      problems.push(`MAT-03: ${row.code} está coberta, mas não aponta nenhum arquivo`);
      continue;
    }
    let found = false;
    for (const path of row.files) {
      const [repo, ...rest] = path.split('/');
      const text = contentsOf(repos[repo], rest.join('/'), files[repo]);
      if (text === null) problems.push(`MAT-03: ${row.code} aponta ${path}, que não existe`);
      else if (mentions(text, row.code)) found = true;
    }
    if (!found) {
      problems.push(`MAT-04: ${row.code} está coberta, mas nenhum arquivo apontado traz o código`);
    }
  }

  // MAT-05: cada teste traz o código de uma regra que está na matriz.
  for (const repo of ['fe', 'be']) {
    for (const { file, title } of testTitles(repos[repo], files[repo])) {
      const codes = [...title.matchAll(CODE)].map((m) => m[1]);
      if (codes.length === 0) problems.push(`MAT-05: ${repo}/${file}: "${title}" sem código`);
      for (const code of codes) {
        if (!seen.has(code)) {
          problems.push(`MAT-05: ${repo}/${file}: "${title}" usa ${code}, que não está na matriz`);
        }
      }
    }
  }
  // MAT-06: a revisão de aceite só cita regras da matriz, e "Atendido" só com regras cobertas.
  const acceptance = join(frontendDir, 'docs', 'aceite.md');
  if (existsSync(acceptance)) {
    const status = new Map(rows.map((r) => [r.code, r.status]));
    for (const line of readFileSync(acceptance, 'utf8').split('\n')) {
      if (!/^\|\s*\d+\s*\|/.test(line)) continue;
      const [number, , situation, ...rest] = cells(line);
      const codes = [...rest.join(' ').matchAll(CODE)].map((m) => m[1]);
      for (const code of codes) {
        if (!status.has(code)) {
          problems.push(
            `MAT-06: o critério ${number} do aceite cita ${code}, que não está na matriz`,
          );
        } else if (situation === 'Atendido' && status.get(code) !== 'coberto') {
          problems.push(
            `MAT-06: o critério ${number} do aceite está "Atendido", mas ${code} está "${status.get(code)}"`,
          );
        }
      }
    }
  }
  return problems;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const here = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  const frontendDir = resolve(process.argv[2] ?? here);
  const backendDir = resolve(
    process.argv[3] ?? process.env.FORJA_BACKEND_DIR ?? join(frontendDir, '..', 'forja-backend'),
  );
  if (!existsSync(join(backendDir, 'supabase'))) {
    console.error(`forja-backend não encontrado em ${backendDir}`);
    process.exit(1);
  }
  const problems = checkMatrix({ frontendDir, backendDir });
  if (problems.length > 0) {
    console.error(`Matriz fora de acordo com os repositórios:\n- ${problems.join('\n- ')}`);
    process.exit(1);
  }
  console.log('ok  matriz de acordo com os dois repositórios');
}
