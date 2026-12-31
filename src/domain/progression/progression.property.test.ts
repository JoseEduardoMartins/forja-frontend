import * as fc from 'fast-check';

import { environment } from '../../../tests/builders/arbitraries';
import { domainCatalog } from '../../../tests/builders/domain';
import { environmentFor, progressionOptions } from '../../../tests/builders/progression';
import { propertyRuns } from '../../../tests/support/property-runs';
import { controlsOf, workoutControlsSchema } from '../controls/schema';
import { unavailability, usableEquipment } from '../environment/availability';
import { loadSource } from '../environment/loads';
import { prescribe } from '../generator/prescription';
import type { Prescription } from '../types';
import { applySuggestion } from './apply';
import { suggestProgression } from './suggest';
import type { RecentSession, SessionSet } from './types';

const profile = { goal: 'hypertrophy', level: 'intermediate', age: 30 } as const;
const exercises = domainCatalog.exercises.filter((e) => e.tracksReps || e.tracksTime);

const halfKg = (max: number) => fc.integer({ min: 0, max: max * 2 }).map((n) => n / 2);

/** Valores perto dos limites da faixa, para cair nas regras, e às vezes qualquer um. */
const nearRange = (r: { min: number; max: number }, extra: number, top: number) =>
  fc.oneof(
    fc.constantFrom(Math.max(r.min - 1, 0), r.min, r.max, r.max + extra),
    fc.integer({ min: 0, max: top }),
  );

/** Uma série com valores quaisquer nos controles ligados, concluída ou não. */
const setFor = (p: Prescription): fc.Arbitrary<SessionSet> =>
  fc.record({
    isWarmup: fc.constantFrom(false, false, false, false, false, true),
    reps: p.reps ? nearRange(p.reps, 2, 30) : fc.constant(null),
    durationS: p.seconds ? nearRange(p.seconds, 5, 1200) : fc.constant(null),
    loadKg: p.loadMode ? halfKg(120) : fc.constant(null),
    completedAt: fc.option(fc.constant('2027-03-01T10:00:00.000Z'), { freq: 5 }),
  });

/** Todas as séries previstas concluídas no mesmo ponto da faixa, para alcançar aumentar e reduzir. */
const uniformSets = (p: Prescription): fc.Arbitrary<SessionSet[]> =>
  fc
    .record({
      at: fc.constantFrom<'below' | 'min' | 'max' | 'beyond'>('below', 'min', 'max', 'beyond'),
      loadKg: p.loadMode ? fc.option(halfKg(120), { freq: 3 }) : fc.constant(null),
    })
    .map(({ at, loadKg }) => {
      const pick = (r: { min: number; max: number } | null, extra: number) =>
        r === null
          ? null
          : { below: Math.max(r.min - 1, 0), min: r.min, max: r.max, beyond: r.max + extra }[at];
      return Array.from({ length: p.sets }, () => ({
        isWarmup: false,
        reps: pick(p.reps, 2),
        durationS: pick(p.seconds, 5),
        loadKg: loadKg ?? p.loadKg,
        completedAt: '2027-03-01T10:00:00.000Z',
      }));
    });

/** O ambiente do exercício, com detalhes de carga sorteados, ou um ambiente qualquer. */
const environmentOf = (exercise: (typeof exercises)[number]) =>
  fc.oneof(
    environment,
    fc
      .record({
        loadStepKg: fc.option(fc.constantFrom(0.5, 1, 2, 2.5, 5), { freq: 3 }),
        availableLoadsKg: fc.option(
          fc
            .uniqueArray(halfKg(60), { minLength: 1, maxLength: 6 })
            .map((l) => [...l].sort((a, b) => a - b)),
          { freq: 3 },
        ),
        maxLoadKg: fc.option(halfKg(100), { freq: 2 }),
      })
      .map((load) => environmentFor(exercise, load)),
  );

const scenario = fc
  .constantFrom(...exercises)
  .chain((exercise) =>
    fc.record({
      exercise: fc.constant(exercise),
      environment: environmentOf(exercise),
      goal: fc.constantFrom(
        'strength',
        'hypertrophy',
        'endurance',
        'weight_loss',
        'general_health',
      ),
      level: fc.constantFrom('beginner', 'intermediate', 'advanced'),
      sessionMinutes: fc.integer({ min: 20, max: 120 }),
    }),
  )
  .chain((drawn) => {
    // A carga do plano às vezes é um dos pesos do ambiente, para alcançar as regras de carga.
    const listed = loadSource(drawn.exercise, drawn.environment, domainCatalog)?.availableLoadsKg;
    const any = fc.option(halfKg(120), { freq: 4 });
    const kg = listed ? fc.oneof(fc.constantFrom(...listed), any) : any;
    return kg.map((loadKg) => ({ ...drawn, loadKg }));
  })
  .chain(({ exercise, goal, level, environment: env, loadKg, sessionMinutes }) => {
    const base = prescribe(exercise, { goal, level, age: 30, role: 'main' });
    const plan: Prescription = { ...base, loadKg: base.loadMode ? loadKg : null };
    const one = fc.record({
      sessionExerciseId: fc.uuid(),
      status: fc.constantFrom('completed', 'completed', 'completed', 'abandoned') as fc.Arbitrary<
        RecentSession['status']
      >,
      finishedAt: fc
        .integer({ min: 1, max: 28 })
        .map((d) => `2027-02-${String(d).padStart(2, '0')}T11:00:00.000Z`),
      environmentId: fc.constantFrom('env-a', 'env-b'),
      prescription: fc.constantFrom(plan, plan, plan, {
        ...plan,
        loadKg: plan.loadKg === null ? 10 : null,
      }),
      effort: fc.constantFrom('easy', 'right', 'hard', null) as fc.Arbitrary<
        RecentSession['effort']
      >,
      hadPain: fc.constantFrom(false, false, false, false, true),
      sets: fc.oneof(
        uniformSets(plan),
        fc.array(setFor(plan), { minLength: plan.sets, maxLength: plan.sets }),
        fc.array(setFor(plan), { minLength: 0, maxLength: plan.sets + 1 }),
      ),
    });
    return fc.record({
      exercise: fc.constant(exercise),
      environment: fc.constant(env),
      plan: fc.constant(plan),
      sessionMinutes: fc.constant(sessionMinutes),
      sessions: fc.array(one, { minLength: 1, maxLength: 4 }),
    });
  });

describe('progressão com qualquer entrada', () => {
  it('PRO-38, PRO-39: dor nunca evolui; valores válidos; carga e variação existem no ambiente', async () => {
    await fc.assert(
      fc.property(scenario, ({ exercise, environment: env, plan, sessions, sessionMinutes }) => {
        const options = progressionOptions(exercise, env, { sessionMinutes });
        const suggestion = suggestProgression(plan, sessions, options)!;
        expect(suggestion.message.length).toBeGreaterThan(0);

        const latest = [...sessions]
          .filter((s) => s.status === 'completed')
          .sort((a, b) => b.finishedAt.localeCompare(a.finishedAt))[0];
        if (latest?.hadPain) {
          expect(suggestion.action).toBe('swap');
        }
        if (suggestion.action === 'increase' || suggestion.action === 'harder_variation') {
          expect(latest?.hadPain).toBe(false);
        }

        for (const v of [
          suggestion.currentValue,
          suggestion.suggestedValue,
          suggestion.goal?.value,
        ]) {
          if (v === null || v === undefined) continue;
          expect(Number.isFinite(v)).toBe(true);
          expect(v).toBeGreaterThanOrEqual(0);
        }

        if (suggestion.variable === 'load' && suggestion.suggestedValue !== null) {
          const source = loadSource(exercise, env, domainCatalog)!;
          expect(source).not.toBeNull();
          if (source.maxKg !== null)
            expect(suggestion.suggestedValue).toBeLessThanOrEqual(source.maxKg);
          if (source.availableLoadsKg)
            expect(source.availableLoadsKg).toContain(suggestion.suggestedValue);
        }

        if (suggestion.suggestedExerciseId !== null) {
          const variation = domainCatalog.exercises.find(
            (e) => e.id === suggestion.suggestedExerciseId,
          )!;
          const usable = usableEquipment(env, domainCatalog.equipment);
          expect(variation.familyId).toBe(exercise.familyId);
          expect(unavailability(variation, env, usable)).toBeNull();
          const direction = suggestion.action === 'harder_variation' ? 1 : -1;
          expect(Math.sign(variation.familyLevel! - exercise.familyLevel!)).toBe(direction);
        }

        // Aceitar dá um treino válido, e aceitar de novo não muda nada (PRO-30).
        const item = { exerciseId: exercise.id, prescription: plan };
        const once = applySuggestion(item, suggestion, domainCatalog, profile);
        const target = domainCatalog.exercises.find((e) => e.id === once.exerciseId)!;
        const parsed = workoutControlsSchema.safeParse(controlsOf(target, once.prescription));
        expect(parsed.error?.issues ?? []).toEqual([]);
        expect(applySuggestion(once, suggestion, domainCatalog, profile)).toEqual(once);
      }),
      { numRuns: propertyRuns() },
    );
  });
});

describe('progressão de carga com qualquer ambiente', () => {
  const loaded = exercises.filter((e) => e.tracksLoad && e.equipmentOptions.length > 0);
  const loadScenario = fc
    .record({
      exercise: fc.constantFrom(...loaded),
      list: fc.option(
        fc
          .uniqueArray(halfKg(80), { minLength: 1, maxLength: 8 })
          .map((l) => [...l].sort((a, b) => a - b)),
        { freq: 2 },
      ),
      step: fc.constantFrom(0.5, 1, 1.25, 2, 2.5, 5),
      max: fc.option(halfKg(120), { freq: 3 }),
      at: fc.constantFrom<'below' | 'min' | 'max' | 'beyond'>('below', 'min', 'max', 'beyond'),
      effort: fc.constantFrom('easy', 'right', 'hard') as fc.Arbitrary<'easy' | 'right' | 'hard'>,
      twice: fc.boolean(),
    })
    .chain((d) => {
      const kg = d.list ? fc.oneof(fc.constantFrom(...d.list), halfKg(120)) : halfKg(120);
      return kg.map((loadKg) => ({ ...d, loadKg }));
    });

  it('GER-32, PRO-39: a carga sugerida existe no ambiente, respeita o máximo e nunca é negativa', async () => {
    await fc.assert(
      fc.property(loadScenario, ({ exercise, list, step, max, at, effort, twice, loadKg }) => {
        const env = environmentFor(exercise, {
          availableLoadsKg: list,
          loadStepKg: step,
          maxLoadKg: max,
        });
        const base = prescribe(exercise, {
          goal: 'hypertrophy',
          level: 'intermediate',
          age: 30,
          role: 'main',
        });
        const plan: Prescription = { ...base, loadKg };
        const r = (plan.reps ?? plan.seconds)!;
        const value = { below: Math.max(r.min - 1, 0), min: r.min, max: r.max, beyond: r.max + 5 }[
          at
        ];
        const sets = Array.from({ length: plan.sets }, () => ({
          isWarmup: false,
          reps: plan.reps ? value : null,
          durationS: plan.seconds ? (plan.reps ? plan.seconds.max : value) : null,
          loadKg,
          completedAt: '2027-03-01T10:00:00.000Z',
        }));
        const one = (day: number): RecentSession => ({
          sessionExerciseId: `se-${day}`,
          status: 'completed',
          finishedAt: `2027-03-${String(day).padStart(2, '0')}T11:00:00.000Z`,
          environmentId: 'env-a',
          prescription: plan,
          effort,
          hadPain: false,
          sets,
        });
        const suggestion = suggestProgression(
          plan,
          twice ? [one(2), one(1)] : [one(2)],
          progressionOptions(exercise, env),
        )!;
        if (suggestion.variable !== 'load') return;
        const source = loadSource(exercise, env, domainCatalog)!;
        const suggested = suggestion.suggestedValue!;
        expect(Number.isFinite(suggested)).toBe(true);
        expect(suggested).toBeGreaterThanOrEqual(0);
        if (source.maxKg !== null) expect(suggested).toBeLessThanOrEqual(source.maxKg);
        if (source.availableLoadsKg) expect(source.availableLoadsKg).toContain(suggested);
        const assisted = plan.loadMode === 'assisted';
        const easier = suggestion.action === 'decrease';
        // Evoluir deixa mais pesado (ou com menos ajuda); reduzir, o contrário.
        expect(Math.sign(suggested - loadKg)).toBe(easier !== assisted ? -1 : 1);
      }),
      { numRuns: propertyRuns() },
    );
  });
});
