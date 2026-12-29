import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';

const ROOT = join(__dirname, '..', '..');

function testFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === 'node_modules' ? [] : testFiles(path);
    return /\.test\.tsx?$/.test(entry.name) ? [path] : [];
  });
}

describe('testes de propriedades', () => {
  // No fast-check 5, `fc.assert` devolve uma promessa. Sem `await`, o teste termina aprovado antes
  // de a propriedade falhar, e a falha vira uma rejeição solta que derruba o Jest sem semente.
  it('ARQ-04: todo fc.assert é esperado com await ou return', () => {
    const loose = [join(ROOT, 'src'), join(ROOT, 'tests')]
      .flatMap(testFiles)
      .flatMap((file) =>
        readFileSync(file, 'utf8')
          .split('\n')
          .map((line, i) => ({ line: line.trim(), where: `${relative(ROOT, file)}:${i + 1}` }))
          .filter(
            ({ line }) =>
              /\bfc\.assert\(/.test(line) && !/^(await|return)\s+fc\.assert\(/.test(line),
          ),
      )
      .map(({ where }) => where);
    expect(loose).toEqual([]);
  });
});
