import { lighterLoad, nextLoad } from './loads';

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
