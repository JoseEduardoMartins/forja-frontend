import * as fc from 'fast-check';

import { environment, environmentItem } from '../../../tests/builders/arbitraries';
import { domainCatalog } from '../../../tests/builders/domain';
import { assessCoverage } from '../generator/coverage';
import type { Environment } from '../types';
import { availableExercises } from './availability';
import { loadSource } from './loads';

const ids = (env: Environment) => new Set(availableExercises(domainCatalog, env).map((e) => e.id));
const improvised = new Set(domainCatalog.equipment.filter((e) => e.isImprovised).map((e) => e.id));

/** Quantidade que de fato conta: sem item, zero; improvisado sem confirmação, zero. */
const counted = (env: Environment, equipmentId: string) => {
  const found = env.equipment.find((e) => e.equipmentId === equipmentId);
  if (!found || (improvised.has(equipmentId) && !found.safetyConfirmed)) return 0;
  return found.quantity;
};

describe('disponibilidade em qualquer ambiente', () => {
  it('AMB-15: acrescentar ou aumentar um equipamento nunca reduz os exercícios disponíveis', async () => {
    await fc.assert(
      fc.property(environment, environmentItem, (env, extra) => {
        const before = ids(env);
        const others = env.equipment.filter((e) => e.equipmentId !== extra.equipmentId);
        const current = env.equipment.find((e) => e.equipmentId === extra.equipmentId);
        const grown = {
          ...extra,
          quantity: Math.max(extra.quantity, current?.quantity ?? 0),
          safetyConfirmed: extra.safetyConfirmed || (current?.safetyConfirmed ?? false),
        };
        const after = ids({ ...env, equipment: [...others, grown] });
        for (const id of before) expect(after.has(id)).toBe(true);
      }),
    );
  });

  it('AMB-15: liberar espaço ou impacto nunca reduz os exercícios disponíveis', async () => {
    await fc.assert(
      fc.property(environment, (env) => {
        const before = ids(env);
        const after = ids({ ...env, space: 'normal', allowsImpact: true });
        for (const id of before) expect(after.has(id)).toBe(true);
      }),
    );
  });

  it('AMB-01 a AMB-04, AMB-07: todo exercício disponível tem uma combinação completa, cabe no espaço e no impacto', async () => {
    await fc.assert(
      fc.property(environment, (env) => {
        for (const exercise of availableExercises(domainCatalog, env)) {
          const complete =
            exercise.equipmentOptions.length === 0 ||
            exercise.equipmentOptions.some((group) =>
              group.every((r) => counted(env, r.equipmentId) >= r.minQuantity),
            );
          expect(complete).toBe(true);
          if (env.space === 'small') expect(exercise.spaceRequired).toBe('small');
          if (!env.allowsImpact) expect(exercise.impact).not.toBe('high');
        }
      }),
    );
  });

  it('AMB-06: objeto improvisado sem confirmação é como se não existisse', async () => {
    await fc.assert(
      fc.property(environment, (env) => {
        const without = {
          ...env,
          equipment: env.equipment.filter(
            (e) => !improvised.has(e.equipmentId) || e.safetyConfirmed,
          ),
        };
        expect(ids(env)).toEqual(ids(without));
      }),
    );
  });

  it('COB-04, COB-05: em qualquer ambiente, os 11 grupos aparecem e todo grupo não good tem motivo', async () => {
    await fc.assert(
      fc.property(environment, (env) => {
        const coverage = assessCoverage(domainCatalog, env, availableExercises(domainCatalog, env));
        expect(coverage.map((c) => c.muscle)).toEqual(
          domainCatalog.muscleGroups.map((m) => m.slug),
        );
        for (const c of coverage) expect(c.reason === null).toBe(c.status === 'good');
      }),
    );
  });

  it('GER-33, AMB-13: a origem da carga só tem números válidos, e só os que o usuário informou', async () => {
    await fc.assert(
      fc.property(environment, (env) => {
        for (const exercise of availableExercises(domainCatalog, env)) {
          const source = loadSource(exercise, env, domainCatalog);
          if (!source) continue;
          const detail = env.equipment.find((e) => e.equipmentId === source.equipmentId);
          expect(source.maxKg).toBe(detail?.maxLoadKg ?? null);
          for (const n of [...(source.availableLoadsKg ?? []), source.stepKg, source.maxKg]) {
            if (n !== null) {
              expect(Number.isFinite(n)).toBe(true);
              expect(n).toBeGreaterThan(0);
            }
          }
        }
      }),
    );
  });
});
