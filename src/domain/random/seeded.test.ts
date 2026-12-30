import * as fc from 'fast-check';

import { createRandom } from './seeded';

const take = (seed: string, n: number) => {
  const random = createRandom(seed);
  return Array.from({ length: n }, () => random.next());
};

describe('sorteio com semente', () => {
  it('GER-01: mesma semente, mesma sequência', async () => {
    await fc.assert(
      fc.property(fc.string(), (seed) => {
        expect(take(seed, 20)).toEqual(take(seed, 20));
      }),
    );
  });

  it('GER-01: a sequência de uma semente fixa não muda entre versões do código', () => {
    // Valores gravados: se mudarem, a versão do gerador precisa mudar junto (decisão 47).
    expect(take('forja', 3).map((n) => n.toFixed(10))).toEqual(SEQUENCE_FORJA);
  });

  it('GER-01: sementes diferentes dão sequências diferentes', () => {
    expect(take('semente-a', 5)).not.toEqual(take('semente-b', 5));
  });

  it('GER-33: next fica em [0, 1) e int em [0, n)', async () => {
    await fc.assert(
      fc.property(fc.string(), fc.integer({ min: 1, max: 1000 }), (seed, n) => {
        const random = createRandom(seed);
        for (let i = 0; i < 50; i++) {
          const x = random.next();
          expect(x).toBeGreaterThanOrEqual(0);
          expect(x).toBeLessThan(1);
          const k = random.int(n);
          expect(Number.isInteger(k)).toBe(true);
          expect(k).toBeGreaterThanOrEqual(0);
          expect(k).toBeLessThan(n);
        }
      }),
    );
  });

  it('GER-10: peso zero, negativo ou inválido nunca é escolhido; sem peso positivo, null', async () => {
    await fc.assert(
      fc.property(fc.string(), (seed) => {
        const random = createRandom(seed);
        const items = ['zero', 'negativo', 'nan', 'infinito', 'ok'];
        const weights: Record<string, number> = {
          zero: 0,
          negativo: -1,
          nan: Number.NaN,
          infinito: Number.POSITIVE_INFINITY,
          ok: 1,
        };
        for (let i = 0; i < 20; i++)
          expect(random.pickWeighted(items, (x) => weights[x]!)).toBe('ok');
        expect(random.pickWeighted(['a'], () => 0)).toBeNull();
        expect(random.pickWeighted([], () => 1)).toBeNull();
      }),
    );
  });

  it('GER-10: a frequência acompanha o peso (peso 3 sai cerca de 3 vezes mais)', () => {
    const random = createRandom('frequencia');
    const counts = { leve: 0, pesado: 0 };
    for (let i = 0; i < 20_000; i++) {
      const pick = random.pickWeighted(['leve', 'pesado'] as const, (x) =>
        x === 'pesado' ? 3 : 1,
      );
      counts[pick!] += 1;
    }
    expect(counts.pesado / counts.leve).toBeGreaterThan(2.8);
    expect(counts.pesado / counts.leve).toBeLessThan(3.2);
  });
});

// Gravado da versão forja-gen/1. Não é regra de negócio: é a trava que garante a reprodução.
const SEQUENCE_FORJA = ['0.8824811198', '0.7544994496', '0.9729274332'];
