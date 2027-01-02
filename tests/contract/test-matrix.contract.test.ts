/**
 * @jest-environment node
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

/**
 * O conferidor da matriz (scripts/check-matrix.mjs), rodado sobre dois repositórios de exemplo. A
 * conferência da matriz de verdade roda no CI, no job que baixa também o forja-backend.
 */
const SCRIPT = join(__dirname, '..', '..', 'scripts', 'check-matrix.mjs');

const SUMMARY = (covered: number, waiting: number) => `## Resumo

| Situação              | Regras |
| --------------------- | -----: |
| coberto               | ${covered} |
| falta teste           | 0 |
| aguarda implementação | ${waiting} |
| regra ambígua         | 0 |
| **total**             | **${covered + waiting}** |
`;

const GOOD_MATRIX = `# Matriz

${SUMMARY(3, 1)}
## 1. Regras

| Código | Regra | Tipo | Arquivo | P | Fase | Situação |
| ------ | ----- | ---- | ------- | - | ---- | -------- |
| AAA-01 | Uma regra | Unitário | \`fe/src/a.test.ts\` | P0 | 1 | coberto |
| AAA-02 | Outra, no banco | Banco | \`be/tests/b.test.mjs\` | P0 | 2 | coberto |
| AAA-03 | Ainda não feita | Unitário | \`fe/src/c.test.ts\` | P1 | 9 | aguarda implementação |

### 1.2 Com arquivo padrão

Arquivo de todos, salvo indicação: \`fe/src/a.test.ts\`.

| Código | Situação | Esperado | Tipo | P | Fase | Situação |
| ------ | -------- | -------- | ---- | - | ---- | -------- |
| BBB-01 | Caso | Resultado | Unitário | P0 | 4 | coberto |
`;

const FILES: Record<string, string> = {
  'fe/docs/test-matrix.md': GOOD_MATRIX,
  'fe/src/a.test.ts': "it('AAA-01: faz a coisa', () => {});\nit('BBB-01: o caso', () => {});\n",
  'be/supabase/config.toml': '',
  'be/tests/b.test.mjs': "test('AAA-02: o banco recusa', () => {});\n",
};

let root = '';
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'matriz-'));
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

function check(changes: Record<string, string | null> = {}) {
  const files: Record<string, string | null> = { ...FILES, ...changes };
  for (const [path, text] of Object.entries(files)) {
    if (text === null) continue;
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }
  const run = spawnSync('node', [SCRIPT, join(root, 'fe'), join(root, 'be')], {
    encoding: 'utf8',
  });
  return { status: run.status, output: `${run.stdout}${run.stderr}` };
}

const matrix = (from: string, to: string) => ({
  'fe/docs/test-matrix.md': GOOD_MATRIX.replace(from, to),
});

describe('conferência da matriz', () => {
  it('MAT-01: a matriz de acordo com os repositórios passa', () => {
    expect(check()).toEqual({ status: 0, output: expect.stringContaining('ok') });
  });

  it('MAT-01: o resumo precisa contar as linhas de cada situação e o total', () => {
    const wrong = check(matrix(SUMMARY(3, 1), SUMMARY(4, 1)));
    expect(wrong.status).toBe(1);
    expect(wrong.output).toContain('MAT-01: o resumo diz 4 "coberto", a matriz tem 3');
    expect(wrong.output).toContain('MAT-01: o resumo diz 5 no total, a matriz tem 4');
  });

  it('MAT-02: a mesma regra em duas linhas é recusada', () => {
    const twice = check(matrix('| BBB-01 | Caso', '| AAA-01 | Caso'));
    expect(twice.status).toBe(1);
    expect(twice.output).toMatch(/MAT-02: AAA-01 aparece nas linhas \d+ e \d+/);
  });

  it('MAT-03: regra coberta que aponta um arquivo que não existe é recusada', () => {
    const missing = check({ 'be/tests/b.test.mjs': null });
    expect(missing.status).toBe(1);
    expect(missing.output).toContain('MAT-03: AAA-02 aponta be/tests/b.test.mjs, que não existe');
  });

  it('MAT-03: regra coberta sem arquivo nem arquivo padrão da seção é recusada', () => {
    const none = check(matrix('Arquivo de todos, salvo indicação: `fe/src/a.test.ts`.', ''));
    expect(none.status).toBe(1);
    expect(none.output).toContain('MAT-03: BBB-01 está coberta, mas não aponta nenhum arquivo');
  });

  it('MAT-04: regra coberta cujo arquivo não traz o código é recusada', () => {
    const renamed = check({
      'fe/src/a.test.ts': "it('AAA-01: faz a coisa', () => {});\nit('BBB-010: outro', () => {});\n",
      'fe/docs/test-matrix.md': GOOD_MATRIX.replace(
        '| BBB-01 | Caso',
        '| BBB-010 | Outro | x | Unitário | P0 | 4 | aguarda implementação |\n| BBB-01 | Caso',
      ).replace(SUMMARY(3, 1), SUMMARY(3, 2)),
    });
    expect(renamed.status).toBe(1);
    expect(renamed.output).toContain(
      'MAT-04: BBB-01 está coberta, mas nenhum arquivo apontado traz o código',
    );
  });

  it('MAT-04: regra só aguardando implementação não precisa de arquivo', () => {
    expect(check({ 'fe/src/c.test.ts': null }).status).toBe(0);
  });

  it('MAT-05: teste sem código de regra é recusado, nos dois repositórios', () => {
    const untitled = check({
      'fe/src/d.test.tsx': "it('decisão 12: sem código', () => {});\n",
      'be/tests/e.test.mjs': 'test("também sem código", () => {});\n',
    });
    expect(untitled.status).toBe(1);
    expect(untitled.output).toContain(
      'MAT-05: fe/src/d.test.tsx: "decisão 12: sem código" sem código',
    );
    expect(untitled.output).toContain(
      'MAT-05: be/tests/e.test.mjs: "também sem código" sem código',
    );
  });

  it('MAT-05: o título de um it.each em várias linhas, com parênteses nos dados, também é conferido', () => {
    const each = check({
      'fe/src/d.test.ts': "it.each([\n  [Math.abs(1), 2],\n])('soma %i e %i', () => {});\n",
    });
    expect(each.status).toBe(1);
    expect(each.output).toContain('MAT-05: fe/src/d.test.ts: "soma %i e %i" sem código');
  });

  it('MAT-05: teste com código que não está na matriz é recusado', () => {
    const unknown = check({ 'fe/src/d.test.ts': "it.each([1])('ZZZ-09: %s', () => {});\n" });
    expect(unknown.status).toBe(1);
    expect(unknown.output).toContain('"ZZZ-09: %s" usa ZZZ-09, que não está na matriz');
  });

  it('MAT-06: o aceite só cita regras da matriz e só diz "Atendido" com regras cobertas', () => {
    const table = (row: string) => ({
      'fe/docs/aceite.md': `| # | Critério | Situação | Regras |\n| - | - | - | - |\n${row}\n`,
    });
    expect(check(table('| 1 | Um critério | Atendido | AAA-01, BBB-01 |')).status).toBe(0);
    expect(check(table('| 1 | Parcial | Falta a jornada | AAA-01, AAA-03 |')).status).toBe(0);

    const unknown = check(table('| 2 | Outro | Atendido | AAA-01, ZZZ-01 |'));
    expect(unknown.status).toBe(1);
    expect(unknown.output).toContain(
      'MAT-06: o critério 2 do aceite cita ZZZ-01, que não está na matriz',
    );

    const waiting = check(table('| 3 | Cedo demais | Atendido | AAA-03 |'));
    expect(waiting.status).toBe(1);
    expect(waiting.output).toContain(
      'MAT-06: o critério 3 do aceite está "Atendido", mas AAA-03 está "aguarda implementação"',
    );
  });
});
