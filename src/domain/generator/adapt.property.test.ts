import * as fc from 'fast-check';

import { environment, generatorInput } from '../../../tests/builders/arbitraries';
import { domainCatalog } from '../../../tests/builders/domain';
import { propertyRuns } from '../../../tests/support/property-runs';
import { controlsOf, workoutControlsSchema } from '../controls/schema';
import { unavailability, usableEquipment } from '../environment/availability';
import { loadSource } from '../environment/loads';
import { adaptWorkout } from './adapt';
import { generateWorkoutPlan } from './generate';

const byId = new Map(domainCatalog.exercises.map((e) => [e.id, e]));
// Decisão 39, escrita aqui de novo para não conferir a adaptação com o próprio filtro.
const MAX_DIFFICULTY = { beginner: 1, intermediate: 2, advanced: 3 } as const;

describe('adaptar qualquer treino a qualquer lugar', () => {
  it('EXE-06, EXE-07, EXE-17: só o que existe aqui, cada exercício do plano uma vez, plano intacto', async () => {
    await fc.assert(
      fc.property(
        generatorInput(environment),
        environment,
        fc.string({ maxLength: 8 }),
        (input, today, seed) => {
          const result = generateWorkoutPlan(input, domainCatalog, 'plano');
          if (!result.ok) throw new Error(result.reason);
          const workout = result.plan.days[0]!.exercises.map((e) => ({
            exerciseId: e.exerciseId,
            prescription: e.prescription,
          }));
          const before = structuredClone(workout);
          const context = { ...input, environmentId: 'hoje' };
          const adapted = adaptWorkout(workout, today, domainCatalog, seed, context);

          expect(workout).toEqual(before);
          const usable = usableEquipment(today, domainCatalog.equipment);
          const ids = adapted.exercises.map((e) => e.exerciseId);
          expect(new Set(ids).size).toBe(ids.length);
          const covered = [
            ...adapted.exercises.map((e) => e.originalExerciseId),
            ...adapted.omitted.map((o) => o.exerciseId),
          ];
          expect([...covered].sort()).toEqual(workout.map((w) => w.exerciseId).sort());

          for (const e of adapted.exercises) {
            const exercise = byId.get(e.exerciseId)!;
            expect(unavailability(exercise, today, usable)).toBeNull();
            if (e.status === 'kept') {
              expect(e.exerciseId).toBe(e.originalExerciseId);
            } else {
              expect(unavailability(byId.get(e.originalExerciseId)!, today, usable)).not.toBeNull();
              expect(exercise.difficulty).toBeLessThanOrEqual(MAX_DIFFICULTY[input.level]);
              expect(input.blockedExerciseIds).not.toContain(e.exerciseId);
              expect(
                exercise.contraindications.filter((c) =>
                  (input.limitations as string[]).includes(c),
                ),
              ).toEqual([]);
            }
            expect(
              workoutControlsSchema.safeParse(controlsOf(exercise, e.prescription)).success,
            ).toBe(true);
            if (e.prescription.loadKg !== null) {
              const source = loadSource(exercise, today, domainCatalog);
              if (source?.maxKg != null)
                expect(e.prescription.loadKg).toBeLessThanOrEqual(source.maxKg);
              if (source?.availableLoadsKg)
                expect(source.availableLoadsKg).toContain(e.prescription.loadKg);
            }
          }
          for (const o of adapted.omitted) {
            expect(unavailability(byId.get(o.exerciseId)!, today, usable)).not.toBeNull();
          }
        },
      ),
      { numRuns: propertyRuns() },
    );
  });
});
