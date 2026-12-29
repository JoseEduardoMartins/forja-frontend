import { backoffDelay } from './backoff';

describe('espera crescente', () => {
  it.each([
    [1, 2_000],
    [2, 4_000],
    [3, 8_000],
    [4, 16_000],
    [8, 256_000],
    [9, 300_000],
    [50, 300_000],
  ])('SIN-16: depois de %i falha(s), espera %i ms (até 5 min)', (failures, expected) => {
    expect(backoffDelay(failures)).toBe(expected);
  });

  it('SIN-16: sem falha, não espera', () => {
    expect(backoffDelay(0)).toBe(0);
  });
});
