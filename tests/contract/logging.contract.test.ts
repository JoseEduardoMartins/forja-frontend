import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';

const ROOT = join(__dirname, '..', '..');

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return /\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) ? [path] : [];
  });
}

describe('registros', () => {
  // Um `console.*` fora do módulo de registros escaparia da lista de campos (decisão 154).
  it('SEG-08: só src/data/logger.ts escreve no console', () => {
    const loose = [join(ROOT, 'src'), join(ROOT, 'app')]
      .flatMap(sourceFiles)
      .filter((file) => relative(ROOT, file) !== join('src', 'data', 'logger.ts'))
      .flatMap((file) =>
        readFileSync(file, 'utf8')
          .split('\n')
          .map((line, i) => ({ line, where: `${relative(ROOT, file)}:${i + 1}` }))
          .filter(({ line }) => /\bconsole\s*\.\s*[a-z]+\s*\(/.test(line)),
      )
      .map(({ where }) => where);
    expect(loose).toEqual([]);
  });
});
