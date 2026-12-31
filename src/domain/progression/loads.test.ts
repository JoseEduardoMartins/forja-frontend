import { isBigJump, lighterLoad, nextLoad } from './loads';

const source = (o: { list?: number[]; step?: number; max?: number } = {}) => ({
  equipmentId: 'eq',
  availableLoadsKg: o.list ?? null,
  stepKg: o.step ?? null,
  maxKg: o.max ?? null,
});

describe('carga sugerida dentro do ambiente (continuação, 5)', () => {
  it('GER-32: carga acima do máximo do ambiente reduz para o máximo, nunca acima', () => {
    expect(lighterLoad(117.5, source({ step: 2.5, max: 10 }), false)).toBe(10);
    expect(lighterLoad(40, source({ list: [8, 10, 12], max: 10 }), false)).toBe(10);
  });

  it('GER-32: na assistida, menos ajuda também respeita o máximo', () => {
    expect(nextLoad(50, source({ step: 2.5, max: 10 }), true)).toBe(10);
  });

  it('PRO-34: dentro do máximo, segue de 5% a 10% no passo', () => {
    expect(lighterLoad(40, source({ step: 2.5, max: 100 }), false)).toBe(37.5);
    expect(nextLoad(30, source({ step: 2.5, max: 100 }), true)).toBe(27.5);
  });
});

// Decisão 59 e continuação, 5: bordas dos passos de carga, achadas pelos testes de mutação.
describe('próxima carga', () => {
  it.each([
    ['o próximo peso da lista, nunca o mesmo', 10, { list: [8, 10, 12] }, 12],
    ['o maior peso da lista já é o atual', 12, { list: [8, 10, 12] }, null],
    ['o peso igual ao máximo vale', 10, { list: [10, 12, 14], max: 12 }, 12],
    ['o peso acima do máximo não vale', 12, { list: [10, 12, 14], max: 12 }, null],
  ])('PRO-23: %s', (_title, current, o, expected) => {
    expect(nextLoad(current, source(o), false)).toBe(expected);
  });

  it.each([
    ['sem máximo, soma o passo', 40, { step: 2.5 }, 42.5],
    ['chegar exatamente ao máximo vale', 40, { step: 2.5, max: 42.5 }, 42.5],
    ['passar do máximo não vale', 40, { step: 2.5, max: 41 }, null],
    ['sem passo nem lista, não há para onde subir', 40, {}, null],
  ])('GER-32: %s', (_title, current, o, expected) => {
    expect(nextLoad(current, source(o), false)).toBe(expected);
  });

  it.each([
    ['com lista, a maior ajuda abaixo da atual', 10, { list: [2.5, 5, 7.5, 10] }, 7.5],
    ['com lista, sem ajuda menor', 5, { list: [5, 10] }, null],
    ['com passo, nunca abaixo de zero', 2, { step: 2.5 }, 0],
    ['sem ajuda, não há o que tirar', 0, { step: 2.5 }, null],
  ])('PRO-22, PRO-39: na assistida, %s', (_title, current, o, expected) => {
    expect(nextLoad(current, source(o), true)).toBe(expected);
  });
});

describe('carga mais leve', () => {
  it.each([
    ['com lista, o maior entre 5% e 10% abaixo', 40, { list: [35, 36, 37, 38, 39, 40] }, 38],
    ['com lista, 10% abaixo ainda vale', 40, { list: [35, 36, 39, 40] }, 36],
    ['com lista, nada entre 5% e 10%', 40, { list: [35, 38.5, 40] }, null],
    ['com passo, o menor número de passos que reduz 5%', 40, { step: 1 }, 38],
    ['com passo, reduzir exatamente 10% vale', 25, { step: 2.5 }, 22.5],
    ['com passo, reduzir mais de 10% não vale', 20, { step: 2.5 }, null],
    ['sem carga, não há o que reduzir', 0, { list: [0, 5, 10] }, null],
    ['carga igual ao máximo reduz normalmente', 10, { step: 0.5, max: 10 }, 9.5],
  ])('PRO-34: %s', (_title, current, o, expected) => {
    expect(lighterLoad(current, source(o), false)).toBe(expected);
  });

  it('GER-32: acima do máximo, o maior peso da lista que cabe nele', () => {
    expect(lighterLoad(40, source({ list: [6, 8, 10, 12], max: 10 }), false)).toBe(10);
  });

  it.each([
    ['com lista, a menor ajuda entre 5% e 10% acima', 20, { list: [20, 21, 22, 23] }, 21],
    ['com lista, 10% acima ainda vale', 20, { list: [20, 22, 23] }, 22],
    ['com lista, nada entre 5% e 10%', 20, { list: [20, 20.5, 23] }, null],
    ['com passo, chegar exatamente ao máximo vale', 20, { step: 2, max: 22 }, 22],
    ['com passo, passar do máximo não vale', 20, { step: 2, max: 21 }, null],
  ])('PRO-34, PRO-22: na assistida, mais ajuda %s', (_title, current, o, expected) => {
    expect(lighterLoad(current, source(o), true)).toBe(expected);
  });
});

describe('salto grande de carga', () => {
  it.each([
    [20, 22, false],
    [20, 22.5, true],
    [25, 22.5, false],
    [0, 2.5, true],
  ])('PRO-19 a PRO-21: de %p kg para %p kg, salto acima de 10%%: %p', (current, next, big) => {
    expect(isBigJump(current, next)).toBe(big);
  });
});
