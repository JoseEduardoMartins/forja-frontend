import * as fc from 'fast-check';

import { environment, generatorInput } from '../../../tests/builders/arbitraries';
import { domainCatalog, TEMPLATE_SLUGS, templateEnvironment } from '../../../tests/builders/domain';
import { propertyRuns } from '../../../tests/support/property-runs';
import { controlsOf, workoutControlsSchema } from '../controls/schema';
import { unavailability, usableEquipment } from '../environment/availability';
import { loadSource } from '../environment/loads';
import { weeklyPoints } from './coverage';
import { workoutSeconds } from './estimate';
import { eligibleExercises } from './filter';
import { dayLimitSeconds } from './fit-time';
import { generateWorkoutPlan } from './generate';
import type { GeneratedPlan, GeneratorInput } from './types';

const byId = new Map(domainCatalog.exercises.map((e) => [e.id, e]));
// Decisão 39, escrita aqui de novo para não conferir o gerador com ele mesmo.
const MAX_DIFFICULTY = { beginner: 1, intermediate: 2, advanced: 3 } as const;
const seed = fc.string({ minLength: 1, maxLength: 12 });

function generate(input: GeneratorInput, s: string): GeneratedPlan {
  const result = generateWorkoutPlan(input, domainCatalog, s);
  if (!result.ok) throw new Error(result.reason);
  return result.plan;
}

const dayEnvironment = (input: GeneratorInput, i: number) =>
  input.dayEnvironments[i % input.dayEnvironments.length]!;

/** Tudo o que vale para qualquer plano gerado. */
function checkPlan(input: GeneratorInput, plan: GeneratedPlan) {
  expect(plan.days).toHaveLength(input.daysPerWeek);
  plan.days.forEach((day, i) => {
    const { environment: env } = dayEnvironment(input, i);
    const pool = new Set(eligibleExercises(domainCatalog, env, input).map((e) => e.id));
    const ids = day.exercises.map((e) => e.exerciseId);
    // GER-02 e GER-31: cada regra do filtro obrigatório, conferida à parte, no ambiente do dia.
    const usable = usableEquipment(env, domainCatalog.equipment);
    for (const id of ids) {
      const e = byId.get(id)!;
      expect(unavailability(e, env, usable)).toBeNull();
      expect(e.difficulty).toBeLessThanOrEqual(MAX_DIFFICULTY[input.level]);
      expect(input.blockedExerciseIds).not.toContain(id);
      expect(
        e.contraindications.filter((c) => (input.limitations as string[]).includes(c)),
      ).toEqual([]);
    }
    // GER-03: nada repetido no mesmo dia.
    expect(new Set(ids).size).toBe(ids.length);
    // GER-13: cabe no tempo escolhido, com 10% de tolerância.
    expect(day.estimatedSeconds).toBe(workoutSeconds(day.exercises.map((e) => e.prescription)));
    expect(day.estimatedSeconds).toBeLessThanOrEqual(dayLimitSeconds(input.sessionMinutes));
    for (const planned of day.exercises) {
      const exercise = byId.get(planned.exerciseId)!;
      const p = planned.prescription;
      // GER-33: nenhum número negativo, NaN ou infinito; CTL: aceito pelas mesmas regras do banco.
      for (const n of [
        p.sets,
        p.restSeconds,
        p.reps?.min,
        p.reps?.max,
        p.seconds?.min,
        p.seconds?.max,
        p.loadKg,
      ]) {
        if (n === null || n === undefined) continue;
        expect(Number.isFinite(n)).toBe(true);
        expect(n).toBeGreaterThanOrEqual(0);
      }
      expect(workoutControlsSchema.safeParse(controlsOf(exercise, p)).success).toBe(true);
      // GER-32: carga sugerida existe no ambiente e respeita o máximo.
      if (p.loadKg !== null) {
        const source = loadSource(exercise, env, domainCatalog);
        if (source?.maxKg != null) expect(p.loadKg).toBeLessThanOrEqual(source.maxKg);
        if (source?.availableLoadsKg) expect(source.availableLoadsKg).toContain(p.loadKg);
      }
    }
    // GER-21: a partir de 60 anos, no máximo um exercício de equilíbrio por dia, e um se houver opção.
    const balance = day.exercises.filter((e) => e.role === 'balance');
    if (input.age >= 60 && day.kind !== 'cardio_mobility') {
      const hasMobility = [...pool].some((id) => byId.get(id)!.movementPattern === 'mobility');
      expect(balance).toHaveLength(hasMobility ? 1 : 0);
    } else {
      expect(balance).toHaveLength(0);
    }
  });

  // COB-02: grupo abaixo de 4 pontos não fica como "good" e aparece num aviso.
  const points = weeklyPoints(
    plan.days.flatMap((d) =>
      d.exercises.map((e) => ({ exercise: byId.get(e.exerciseId)!, sets: e.prescription.sets })),
    ),
    domainCatalog,
  );
  const codes = plan.warnings.map((w) => w.code);
  for (const c of plan.coverage) {
    expect(c.points).toBe(points[c.muscle]);
    if (points[c.muscle] < 4) expect(c.status).not.toBe('good');
    if (c.gap === 'below_target') expect(codes).toContain('coverage_below_target');
    if (c.gap === 'no_exercise' || c.gap === 'missing_pattern')
      expect(codes).toContain('coverage_limited');
  }
}

describe('gerador com qualquer entrada', () => {
  it('GER-02, GER-03, GER-13, GER-16, GER-31 a GER-33, COB-02: regras de qualquer plano', async () => {
    await fc.assert(
      fc.property(generatorInput(environment), seed, (input, s) => {
        checkPlan(input, generate(input, s));
      }),
      { numRuns: propertyRuns() },
    );
  });

  it('GER-01: mesma entrada, catálogo, semente e versão dão o mesmo plano', async () => {
    await fc.assert(
      fc.property(generatorInput(environment), seed, (input, s) => {
        expect(generate(input, s)).toEqual(generate(structuredClone(input), s));
      }),
      { numRuns: propertyRuns(25) },
    );
  });

  it.each(TEMPLATE_SLUGS)(
    'GER-02: no modelo %s, nenhum treino usa equipamento ausente',
    async (slug) => {
      const template = fc.constant(templateEnvironment(slug));
      await fc.assert(
        fc.property(generatorInput(template), seed, (input, s) => {
          checkPlan(input, generate(input, s));
        }),
        { numRuns: propertyRuns() },
      );
    },
  );
});
