/**
 * Sorteio reproduzível (decisão 47): a semente em texto passa pelo hash cyrb128, que alimenta o
 * gerador sfc32. Mesma semente, mesma sequência, em qualquer aparelho. Nada de `Math.random`.
 */

function cyrb128(text: string): [number, number, number, number] {
  let h1 = 1779033703;
  let h2 = 3144134277;
  let h3 = 1013904242;
  let h4 = 2773480762;
  for (let i = 0; i < text.length; i++) {
    const k = text.charCodeAt(i);
    h1 = h2 ^ Math.imul(h1 ^ k, 597399067);
    h2 = h3 ^ Math.imul(h2 ^ k, 2869860233);
    h3 = h4 ^ Math.imul(h3 ^ k, 951274213);
    h4 = h1 ^ Math.imul(h4 ^ k, 2716044179);
  }
  h1 = Math.imul(h3 ^ (h1 >>> 18), 597399067);
  h2 = Math.imul(h4 ^ (h2 >>> 22), 2869860233);
  h3 = Math.imul(h1 ^ (h3 >>> 17), 951274213);
  h4 = Math.imul(h2 ^ (h4 >>> 19), 2716044179);
  h1 ^= h2 ^ h3 ^ h4;
  h2 ^= h1;
  h3 ^= h1;
  h4 ^= h1;
  return [h1 >>> 0, h2 >>> 0, h3 >>> 0, h4 >>> 0];
}

export type Random = {
  /** Número em [0, 1). */
  next(): number;
  /** Inteiro em [0, n). */
  int(n: number): number;
  /**
   * Escolhe um item com probabilidade proporcional ao peso. Pesos zero ou negativos nunca são
   * escolhidos; sem nenhum peso positivo, devolve `null`. A ordem da lista faz parte da entrada.
   */
  pickWeighted<T>(items: readonly T[], weight: (item: T) => number): T | null;
};

export function createRandom(seed: string): Random {
  let [a, b, c, d] = cyrb128(seed);
  const next = () => {
    a >>>= 0;
    b >>>= 0;
    c >>>= 0;
    d >>>= 0;
    let t = (a + b) | 0;
    a = b ^ (b >>> 9);
    b = (c + (c << 3)) | 0;
    c = (c << 21) | (c >>> 11);
    d = (d + 1) | 0;
    t = (t + d) | 0;
    c = (c + t) | 0;
    return (t >>> 0) / 4294967296;
  };
  return {
    next,
    int: (n) => Math.floor(next() * n),
    pickWeighted(items, weight) {
      const weights = items.map((item) => {
        const w = weight(item);
        return Number.isFinite(w) && w > 0 ? w : 0;
      });
      const total = weights.reduce((sum, w) => sum + w, 0);
      if (total <= 0) return null;
      let target = next() * total;
      for (let i = 0; i < items.length; i++) {
        const w = weights[i]!;
        if (w === 0) continue;
        if (target < w) return items[i]!;
        target -= w;
      }
      // Arredondamento: o último com peso positivo.
      for (let i = items.length - 1; i >= 0; i--) if (weights[i]! > 0) return items[i]!;
      return null;
    },
  };
}
