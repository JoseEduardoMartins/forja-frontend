import * as fc from 'fast-check';

import {
  buildEnvironment,
  buildPrescription,
  domainCatalog,
  exerciseBySlug,
  item,
  templateEnvironment,
  TEMPLATE_SLUGS,
} from '../../../tests/builders/domain';
import { propertyRuns } from '../../../tests/support/property-runs';
import { unavailability, usableEquipment } from '../environment/availability';
import { adaptWorkout, type AdaptContext, type WorkoutItem } from '../generator/adapt';
import { dayChanges, describeChange, hasChanges } from './environment-change';

const context: AdaptContext = {
  goal: 'hypertrophy',
  level: 'advanced',
  age: 30,
  limitations: [],
  blockedExerciseIds: [],
  recordedLoads: [],
  environmentId: 'novo',
};
const workoutOf = (...slugs: string[]): WorkoutItem[] =>
  slugs.map((slug) => ({ exerciseId: exerciseBySlug(slug).id, prescription: buildPrescription() }));
const bodyOnly = templateEnvironment('body-only');
const matOnly = buildEnvironment([item('mat')]);
const name = (id: string) => domainCatalog.exercises.find((e) => e.id === id)!.name;

describe('trocar o ambiente de um dia (decisão 95)', () => {
  it('AMB-19: cada exercício do dia recebe o que acontece com ele, na mesma ordem', () => {
    const workout = workoutOf('push-up', 'machine-chest-press', 'bodyweight-squat');
    const changes = dayChanges(
      workout,
      adaptWorkout(workout, bodyOnly, domainCatalog, 's', context),
    );
    expect(changes.map((c) => c.kind)).toEqual(['kept', 'replaced', 'kept']);
    expect(changes.map((c) => c.fromExerciseId)).toEqual(workout.map((w) => w.exerciseId));
    expect(hasChanges(changes)).toBe(true);
  });

  it('AMB-19: nada indisponível, nada a confirmar', () => {
    const workout = workoutOf('push-up', 'plank');
    const changes = dayChanges(
      workout,
      adaptWorkout(workout, matOnly, domainCatalog, 's', context),
    );
    expect(changes.every((c) => c.kind === 'kept')).toBe(true);
    expect(hasChanges(changes)).toBe(false);
  });

  it('AMB-19: em qualquer modelo, o que fica é possível e o resto troca ou sai, sem perder ninguém', async () => {
    const ids = domainCatalog.exercises.map((e) => e.id);
    await fc.assert(
      fc.property(
        fc.array(fc.constantFrom(...ids), { minLength: 1, maxLength: 8 }),
        fc.constantFrom(...TEMPLATE_SLUGS),
        fc.string({ maxLength: 6 }),
        (exerciseIds, template, seed) => {
          const environment = templateEnvironment(template);
          const workout = exerciseIds.map((exerciseId) => ({
            exerciseId,
            prescription: buildPrescription(),
          }));
          const adapted = adaptWorkout(workout, environment, domainCatalog, seed, context);
          const changes = dayChanges(workout, adapted);
          const usable = usableEquipment(environment, domainCatalog.equipment);
          const possible = (id: string) =>
            unavailability(
              domainCatalog.exercises.find((e) => e.id === id)!,
              environment,
              usable,
            ) === null;
          return (
            changes.length === workout.length &&
            changes.every((c, i) => c.fromExerciseId === workout[i]!.exerciseId) &&
            changes.every((c) =>
              c.kind === 'removed' ? !possible(c.fromExerciseId) : possible(c.exerciseId),
            ) &&
            changes.filter((c) => c.kind === 'removed').length === adapted.omitted.length
          );
        },
      ),
      { numRuns: propertyRuns() },
    );
  });

  it('AMB-19: o texto diz o que continua, o que troca e o que sai, com o motivo', () => {
    const workout = workoutOf('push-up', 'barbell-back-squat');
    const changes = dayChanges(
      workout,
      adaptWorkout(workout, matOnly, domainCatalog, 's', context),
    );
    const [kept, replaced] = changes;
    expect(kept!.kind).toBe('kept');
    expect(describeChange(kept!, name)).toBe(`${name(kept!.fromExerciseId)} continua`);
    expect(replaced!.kind).toBe('replaced');
    expect(describeChange(replaced!, name)).toBe(
      `${name(replaced!.fromExerciseId)} → ${name(replaced!.exerciseId!)}`,
    );
  });

  it('AMB-19: sem substituto no lugar, o exercício sai, e o texto diz por quê', () => {
    // Catálogo só com a puxada e a flexão: no colchonete, a puxada não tem quem a substitua.
    const catalog = {
      ...domainCatalog,
      exercises: [exerciseBySlug('lat-pulldown'), exerciseBySlug('push-up')],
    };
    const workout = workoutOf('lat-pulldown', 'push-up');
    const changes = dayChanges(workout, adaptWorkout(workout, matOnly, catalog, 's', context));
    expect(changes.map((c) => c.kind)).toEqual(['removed', 'kept']);
    expect(describeChange(changes[0]!, name)).toBe(
      `${name(exerciseBySlug('lat-pulldown').id)}: falta equipamento e não há substituto neste lugar. Sai do treino.`,
    );
    expect(hasChanges(changes)).toBe(true);
  });

  it('AMB-19: exercício repetido no dia mantém o alinhamento', () => {
    const workout = workoutOf('barbell-back-squat', 'push-up', 'barbell-back-squat');
    const changes = dayChanges(
      workout,
      adaptWorkout(workout, matOnly, domainCatalog, 's', context),
    );
    expect(changes.map((c) => c.fromExerciseId)).toEqual(workout.map((w) => w.exerciseId));
    expect(changes[1]!.kind).toBe('kept');
  });
});
