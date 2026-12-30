import {
  buildEnvironment,
  buildExercise,
  buildPrescription,
  domainCatalog,
  exerciseBySlug,
  item,
  muscleId,
  templateEnvironment,
} from '../../../tests/builders/domain';
import { generatePlan } from '../../../tests/builders/generator';
import { adaptWorkout, environmentImpact, type AdaptContext, type WorkoutItem } from './adapt';
import { eligibleExercises } from './filter';
import { primaryMuscles } from './slots';

const context = (overrides: Partial<AdaptContext> = {}): AdaptContext => ({
  goal: 'hypertrophy',
  level: 'advanced',
  age: 30,
  limitations: [],
  blockedExerciseIds: [],
  recordedLoads: [],
  environmentId: 'hoje',
  ...overrides,
});
const workoutOf = (...slugs: string[]): WorkoutItem[] =>
  slugs.map((slug) => ({ exerciseId: exerciseBySlug(slug).id, prescription: buildPrescription() }));
const slug = (id: string) => domainCatalog.exercises.find((e) => e.id === id)!.slug;
const bodyOnly = templateEnvironment('body-only');
const matOnly = buildEnvironment([item('mat')]);

describe('treinar em outro lugar hoje', () => {
  it('EXE-06: o treino recebido não muda', () => {
    const workout = workoutOf('machine-chest-press', 'push-up', 'lat-pulldown');
    const before = structuredClone(workout);
    adaptWorkout(workout, bodyOnly, domainCatalog, 's', context());
    expect(workout).toEqual(before);
  });

  it('EXE-06: exercício possível no lugar de hoje fica, com a mesma prescrição', () => {
    const workout = workoutOf('push-up');
    const { exercises } = adaptWorkout(workout, bodyOnly, domainCatalog, 's', context());
    expect(exercises).toEqual([
      expect.objectContaining({
        exerciseId: workout[0]!.exerciseId,
        status: 'kept',
        tier: null,
        prescription: workout[0]!.prescription,
      }),
    ]);
  });

  it('EXE-07: primeiro, outro da mesma família, do nível mais próximo', () => {
    const { exercises } = adaptWorkout(
      workoutOf('parallel-bar-dip'),
      matOnly,
      domainCatalog,
      's',
      context(),
    );
    // Barras paralelas (nível 4) sem as barras: o mergulho no banco também precisa de apoio; fica a flexão fechada (3).
    expect(exercises.map((e) => [slug(e.exerciseId), e.tier])).toEqual([
      ['close-grip-push-up', 'same_family'],
    ]);
  });

  it('EXE-07: na família, empate de distância fica com o nível mais fácil', () => {
    const onlyBar = buildEnvironment([item('pull-up-bar')]);
    const { exercises } = adaptWorkout(
      workoutOf('band-assisted-pull-up'),
      onlyBar,
      domainCatalog,
      's',
      context(),
    );
    expect(exercises.map((e) => [slug(e.exerciseId), e.tier])).toEqual([
      ['negative-pull-up', 'same_family'],
    ]);
  });

  it('EXE-07: sem família, o mesmo padrão com um músculo principal em comum', () => {
    const { exercises } = adaptWorkout(
      workoutOf('machine-chest-press'),
      bodyOnly,
      domainCatalog,
      's',
      context(),
    );
    const chosen = domainCatalog.exercises.find((e) => e.id === exercises[0]!.exerciseId)!;
    expect(exercises[0]!.tier).toBe('same_pattern_and_muscle');
    expect(chosen.movementPattern).toBe('horizontal_push');
    expect(primaryMuscles(chosen, domainCatalog)).toContain('chest');
  });

  it('EXE-07: sem o mesmo padrão, outro exercício do mesmo músculo', () => {
    const pool = eligibleExercises(domainCatalog, bodyOnly, context());
    const quadIsolation = pool.filter(
      (e) =>
        e.movementPattern === 'isolation' && primaryMuscles(e, domainCatalog).includes('quads'),
    );
    expect(quadIsolation).toEqual([]);
    const { exercises } = adaptWorkout(
      workoutOf('leg-extension'),
      bodyOnly,
      domainCatalog,
      's',
      context(),
    );
    const chosen = domainCatalog.exercises.find((e) => e.id === exercises[0]!.exerciseId)!;
    expect(exercises[0]!.tier).toBe('same_muscle');
    expect(primaryMuscles(chosen, domainCatalog)).toContain('quads');
  });

  it('EXE-07: o substituto passa no filtro obrigatório (nível e limitações)', () => {
    const { exercises } = adaptWorkout(
      workoutOf('parallel-bar-dip'),
      matOnly,
      domainCatalog,
      's',
      context({ level: 'beginner' }),
    );
    // Iniciante não recebe a flexão fechada (dificuldade 2): fica com outro do mesmo músculo.
    const chosen = domainCatalog.exercises.find((e) => e.id === exercises[0]!.exerciseId)!;
    const dip = exerciseBySlug('parallel-bar-dip');
    expect(chosen.difficulty).toBe(1);
    expect(
      primaryMuscles(chosen, domainCatalog).some((m) =>
        primaryMuscles(dip, domainCatalog).includes(m),
      ),
    ).toBe(true);
  });

  it('EXE-07: não repete exercício no dia, nem o que já ficou', () => {
    const { exercises } = adaptWorkout(
      workoutOf('push-up', 'machine-chest-press', 'incline-barbell-bench-press'),
      bodyOnly,
      domainCatalog,
      's',
      context(),
    );
    const ids = exercises.map((e) => e.exerciseId);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('EXE-17: sem substituto, o exercício é informado e omitido', () => {
    const special = buildExercise({
      name: 'Exercício raro',
      movementPattern: 'isolation',
      muscles: [{ muscleGroupId: muscleId('calves'), role: 'primary' }],
      equipmentOptions: [
        [
          {
            optionGroup: 1,
            equipmentId: domainCatalog.equipment.find((e) => e.slug === 'calf-machine')!.id,
            minQuantity: 1,
          },
        ],
      ],
    });
    const catalog = { ...domainCatalog, exercises: [special] };
    const result = adaptWorkout(
      [{ exerciseId: special.id, prescription: buildPrescription() }],
      bodyOnly,
      catalog,
      's',
      context(),
    );
    expect(result.exercises).toEqual([]);
    expect(result.omitted).toEqual([
      {
        exerciseId: special.id,
        reason: 'equipment',
        message:
          'Exercício raro: falta equipamento e não há substituto neste lugar. Fica de fora hoje.',
      },
    ]);
  });

  it('EXE-07: mesma semente, mesma adaptação', () => {
    const workout = workoutOf('machine-chest-press', 'lat-pulldown', 'leg-extension');
    expect(adaptWorkout(workout, bodyOnly, domainCatalog, 'x', context())).toEqual(
      adaptWorkout(workout, bodyOnly, domainCatalog, 'x', context()),
    );
  });
});

describe('carga no lugar de hoje', () => {
  const goblet = (loadKg: number): WorkoutItem[] => [
    {
      exerciseId: exerciseBySlug('goblet-squat').id,
      prescription: buildPrescription({ loadKg, loadMode: 'total' }),
    },
  ];

  it('GER-32: peso livre mantido usa o maior peso daqui que não passa do planejado', () => {
    const here = buildEnvironment([
      item('dumbbells', { quantity: 2, availableLoadsKg: [10, 12, 16] }),
    ]);
    const [kept] = adaptWorkout(goblet(14), here, domainCatalog, 's', context()).exercises;
    expect(kept).toMatchObject({ status: 'kept', prescription: { loadKg: 12 }, loadHint: null });
  });

  it('PRO-27: aparelho de outro lugar não serve de referência; vale o histórico daqui', () => {
    const here = buildEnvironment([item('chest-press')]);
    const press: WorkoutItem[] = [
      {
        exerciseId: exerciseBySlug('machine-chest-press').id,
        prescription: buildPrescription({ loadKg: 50, loadMode: 'total' }),
      },
    ];
    const none = adaptWorkout(press, here, domainCatalog, 's', context()).exercises[0]!;
    expect(none).toMatchObject({ status: 'kept', prescription: { loadKg: null } });
    expect(none.loadHint).not.toBeNull();
    const recordedLoads = [
      {
        exerciseId: press[0]!.exerciseId,
        environmentId: 'hoje',
        loadKg: 35,
        recordedAt: '2027-03-01T10:00:00.000Z',
      },
      {
        exerciseId: press[0]!.exerciseId,
        environmentId: 'academia',
        loadKg: 50,
        recordedAt: '2027-03-05T10:00:00.000Z',
      },
    ];
    const known = adaptWorkout(press, here, domainCatalog, 's', context({ recordedLoads }))
      .exercises[0]!;
    expect(known.prescription.loadKg).toBe(35);
  });
});

describe('editar o ambiente de treinos já montados', () => {
  it('AMB-10: aponta só os treinos que ficaram com exercício indisponível, sem mudar nada', () => {
    const plan = generatePlan({ daysPerWeek: 3, trainingStyle: 'weights' }, 'impacto');
    const workouts = plan.days.map((d, i) => ({
      workoutId: `w${i}`,
      items: d.exercises.map((e) => ({ exerciseId: e.exerciseId, prescription: e.prescription })),
    }));
    const before = structuredClone(workouts);
    const environment = plan.generationInput.dayEnvironments[0]!.environment;
    const withoutDumbbells = {
      ...environment,
      equipment: environment.equipment.filter(
        (e) => e.equipmentId !== exerciseBySlugEquipment('dumbbells'),
      ),
    };

    expect(environmentImpact(workouts, environment, domainCatalog, 's', context())).toEqual([]);
    const impact = environmentImpact(workouts, withoutDumbbells, domainCatalog, 's', context());
    expect(workouts).toEqual(before);
    expect(impact.length).toBeGreaterThan(0);
    for (const { workoutId, adapted } of impact) {
      const original = workouts.find((w) => w.workoutId === workoutId)!;
      const changed = adapted.exercises
        .filter((e) => e.status === 'replaced')
        .map((e) => e.originalExerciseId);
      const lost = [...changed, ...adapted.omitted.map((o) => o.exerciseId)];
      expect(lost.length).toBeGreaterThan(0);
      for (const id of lost) {
        expect(original.items.map((i) => i.exerciseId)).toContain(id);
        const needs = domainCatalog.exercises.find((e) => e.id === id)!.equipmentOptions;
        expect(needs.flat().map((r) => r.equipmentId)).toContain(
          exerciseBySlugEquipment('dumbbells'),
        );
      }
    }
  });
});

function exerciseBySlugEquipment(slugName: string): string {
  return domainCatalog.equipment.find((e) => e.slug === slugName)!.id;
}
