import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { GENERATOR_VERSION, generatorConfig } from '../../src/domain/generator/config';

/**
 * Impressão digital de cada versão publicada. Mudou a configuração? Crie uma versão nova e grave a
 * impressão dela aqui; a antiga continua valendo para os planos já gerados (decisão 47).
 * Exceção: enquanto o app não foi publicado (até a Fase 9), nenhum plano foi gerado com
 * `forja-gen/1`, e a impressão dela pode ser atualizada.
 */
const FINGERPRINTS: Record<string, string> = {
  'forja-gen/1': 'c5076df605fdedf9',
};

const fingerprint = (value: unknown) =>
  createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0, 16);

const DOMAIN = join(__dirname, '..', '..', 'src', 'domain');

/**
 * Arquivos de lógica do gerador e da progressão (não a configuração nem os testes). Pasta que ainda
 * não existe no repositório (o git não guarda pasta vazia) não tem número a conferir.
 */
function logicFiles(): string[] {
  return ['generator', 'progression'].flatMap((dir) => {
    const root = join(DOMAIN, dir);
    if (!existsSync(root)) return [];
    return readdirSync(root, { recursive: true, encoding: 'utf8' })
      .filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts') && !/(^|\/)config\.ts$/.test(f))
      .map((f) => join(root, f));
  });
}

describe('configuração do gerador', () => {
  it('GER-34: a configuração bate com a impressão digital da versão', () => {
    expect(generatorConfig.version).toBe(GENERATOR_VERSION);
    expect(fingerprint(generatorConfig)).toBe(FINGERPRINTS[GENERATOR_VERSION]);
  });

  it('GER-34: a lógica do gerador e da progressão não tem números soltos (só 0 e 1)', () => {
    const offenders: string[] = [];
    const files = logicFiles();
    // Nunca passa no vazio: o gerador já tem lógica.
    expect(files.length).toBeGreaterThan(0);
    for (const file of files) {
      const code = readFileSync(file, 'utf8')
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/\/\/.*$/gm, '')
        .replace(/'(?:[^'\\]|\\.)*'|`(?:[^`\\]|\\.)*`|"(?:[^"\\]|\\.)*"/g, "''");
      for (const match of code.matchAll(/(?<![\w.])(\d+(?:\.\d+)?)(?![\w])/g)) {
        if (match[1] !== '0' && match[1] !== '1') offenders.push(`${file}: ${match[1]}`);
      }
    }
    expect(offenders).toEqual([]);
  });
});
