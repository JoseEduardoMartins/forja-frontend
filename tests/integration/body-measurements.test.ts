import * as fc from 'fast-check';

import { createBodyMeasurementsRepository } from '../../src/data/repositories/body-measurements';
import { buildLocalContext } from '../builders/local-context';

describe('medidas de peso', () => {
  it('USR-04: o peso atual é o da medida mais recente, mesmo digitada fora de ordem', () => {
    const { ctx } = buildLocalContext();
    const repo = createBodyMeasurementsRepository(ctx);
    repo.add({ weightKg: 80, measuredAt: '2027-03-01T08:00:00Z' });
    repo.add({ weightKg: 78, measuredAt: '2027-03-09T08:00:00Z' });
    repo.add({ weightKg: 82, measuredAt: '2027-02-01T08:00:00Z' });
    expect(repo.current()?.weightKg).toBe(78);
    expect(repo.list().map((m) => m.weightKg)).toEqual([78, 80, 82]);
  });

  it('USR-04: excluir a mais recente volta para a anterior', () => {
    const { ctx } = buildLocalContext();
    const repo = createBodyMeasurementsRepository(ctx);
    repo.add({ weightKg: 80, measuredAt: '2027-03-01T08:00:00Z' });
    const latest = repo.add({ weightKg: 78, measuredAt: '2027-03-09T08:00:00Z' });
    repo.remove(latest.id);
    expect(repo.current()?.weightKg).toBe(80);
  });

  it('USR-04: qualquer ordem de inserção dá o mesmo peso atual', async () => {
    const day = fc.integer({ min: 1, max: 28 });
    await fc.assert(
      fc.property(fc.uniqueArray(day, { minLength: 1, maxLength: 8 }), (days) => {
        const { ctx } = buildLocalContext();
        const repo = createBodyMeasurementsRepository(ctx);
        for (const d of days) {
          repo.add({
            weightKg: 60 + d,
            measuredAt: `2027-02-${String(d).padStart(2, '0')}T08:00:00Z`,
          });
        }
        expect(repo.current()?.weightKg).toBe(60 + Math.max(...days));
      }),
      { numRuns: 100 },
    );
  });

  it('SIN-30: peso fora do que o servidor aceita é recusado antes de gravar', () => {
    const { ctx } = buildLocalContext();
    const repo = createBodyMeasurementsRepository(ctx);
    expect(() => repo.add({ weightKg: 0, measuredAt: '2027-03-01T08:00:00Z' })).toThrow();
    expect(() => repo.add({ weightKg: 500, measuredAt: '2027-03-01T08:00:00Z' })).toThrow();
    expect(repo.list()).toEqual([]);
  });
});
