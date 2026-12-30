import { generatePlan } from '../../../tests/builders/generator';
import {
  buildEnvironment,
  domainCatalog,
  exerciseBySlug,
  item,
} from '../../../tests/builders/domain';
import { initialLoad, prescribe, type PrescriptionContext } from './prescription';
import type { RecordedLoad } from './types';

const ctx = (overrides: Partial<PrescriptionContext> = {}): PrescriptionContext => ({
  goal: 'hypertrophy',
  level: 'intermediate',
  age: 30,
  role: 'main',
  ...overrides,
});
const squat = exerciseBySlug('barbell-back-squat'); // composto, só repetições, com carga
const lateralRaise = exerciseBySlug('dumbbell-lateral-raise'); // isolador
const plank = exerciseBySlug('plank'); // repetições + tempo
const wallSit = exerciseBySlug('wall-sit'); // só tempo, isometria
const treadmill = exerciseBySlug('treadmill-walk'); // cardio só de tempo
const pushUp = exerciseBySlug('push-up'); // peso do corpo

describe('prescrição inicial', () => {
  it.each([
    ['strength', { min: 4, max: 6 }, 4, 180, 150],
    ['hypertrophy', { min: 8, max: 12 }, 3, 120, 60],
    ['endurance', { min: 15, max: 20 }, 2, 60, 30],
    ['weight_loss', { min: 10, max: 15 }, 3, 75, 45],
    ['general_health', { min: 8, max: 15 }, 2, 90, 60],
  ] as const)(
    'GER-17: %s (intermediário): repetições %o, %i séries, descanso composto %i s e isolador %i s',
    (goal, reps, sets, compoundRest, isolationRest) => {
      const compound = prescribe(squat, ctx({ goal }));
      expect(compound).toMatchObject({ reps, sets, restSeconds: compoundRest, seconds: null });
      expect(prescribe(lateralRaise, ctx({ goal })).restSeconds).toBe(isolationRest);
    },
  );

  it.each([
    ['beginner', 3, 3],
    ['intermediate', 3, 4],
    ['advanced', 4, 5],
  ] as const)(
    'GER-18: %s: %i séries na hipertrofia e %i na força',
    (level, hypertrophy, strength) => {
      expect(prescribe(squat, ctx({ level, age: 30 })).sets).toBe(hypertrophy);
      // Força do iniciante usa 3 (o menor), do intermediário 4 (o meio), do avançado 5 (o maior).
      expect(prescribe(squat, ctx({ level, goal: 'strength' })).sets).toBe(strength);
    },
  );

  it('GER-18: descanso maior no composto e menor no isolador', () => {
    expect(prescribe(squat, ctx()).restSeconds).toBe(120);
    expect(prescribe(lateralRaise, ctx()).restSeconds).toBe(60);
  });

  it.each(['strength', 'hypertrophy', 'endurance', 'weight_loss', 'general_health'] as const)(
    'GER-07: iniciante nunca recebe menos de 8 repetições (%s)',
    (goal) => {
      expect(prescribe(squat, ctx({ goal, level: 'beginner' })).reps!.min).toBeGreaterThanOrEqual(
        8,
      );
    },
  );

  it('GER-19: força para iniciante e para 60+ fica em 8–10; para os demais, 4–6', () => {
    expect(prescribe(squat, ctx({ goal: 'strength', level: 'beginner' })).reps).toEqual({
      min: 8,
      max: 10,
    });
    expect(prescribe(squat, ctx({ goal: 'strength', age: 60 })).reps).toEqual({ min: 8, max: 10 });
    expect(prescribe(squat, ctx({ goal: 'strength' })).reps).toEqual({ min: 4, max: 6 });
  });

  it('GER-08: 59 anos ainda não recebe as regras de idade; 60 completos recebe', () => {
    const at59 = prescribe(squat, ctx({ goal: 'strength', level: 'advanced', age: 59 }));
    const at60 = prescribe(squat, ctx({ goal: 'strength', level: 'advanced', age: 60 }));
    expect(at59).toMatchObject({ reps: { min: 4, max: 6 }, sets: 5, restSeconds: 180 });
    // 60+: faixa mínima de 8, menor número de séries e 30 s a mais de descanso.
    expect(at60).toMatchObject({ reps: { min: 8, max: 10 }, sets: 3, restSeconds: 210 });
  });

  it('GER-20: isometria só de tempo: 15–30 s para iniciante e 30–60 s para os demais', () => {
    expect(prescribe(wallSit, ctx({ level: 'beginner' }))).toMatchObject({
      reps: null,
      seconds: { min: 15, max: 30 },
    });
    expect(prescribe(wallSit, ctx({ level: 'advanced' }))).toMatchObject({
      reps: null,
      seconds: { min: 30, max: 60 },
    });
  });

  it('GER-20: repetições e tempo ligados usam 3–5 repetições de 10–20 s', () => {
    expect(prescribe(plank, ctx())).toMatchObject({
      reps: { min: 3, max: 5 },
      seconds: { min: 10, max: 20 },
    });
  });

  it('GER-23: o cardio do emagrecimento é 1 × 10 min para iniciante e 1 × 15 min para os demais', () => {
    expect(
      prescribe(treadmill, ctx({ goal: 'weight_loss', level: 'beginner', role: 'cardio' })),
    ).toMatchObject({
      sets: 1,
      reps: null,
      seconds: { min: 600, max: 600 },
    });
    expect(prescribe(treadmill, ctx({ goal: 'weight_loss', role: 'cardio' })).seconds).toEqual({
      min: 900,
      max: 900,
    });
  });

  it('CTL-02: controle desligado fica vazio, nunca zero', () => {
    expect(prescribe(pushUp, ctx())).toMatchObject({ seconds: null, loadKg: null, loadMode: null });
    expect(prescribe(squat, ctx())).toMatchObject({
      seconds: null,
      loadKg: null,
      loadMode: 'total',
    });
  });

  it('GER-21: a partir de 60 anos, cada treino tem um exercício de equilíbrio ou mobilidade', () => {
    const older = generatePlan({ age: 60, daysPerWeek: 4, sessionMinutes: 120 });
    for (const day of older.days) {
      const balance = day.exercises.filter((e) => e.role === 'balance');
      expect(balance).toHaveLength(1);
      expect(exerciseById(balance[0]!.exerciseId).movementPattern).toBe('mobility');
    }
    const younger = generatePlan({ age: 59, daysPerWeek: 4, sessionMinutes: 120 });
    expect(younger.days.flatMap((d) => d.exercises).some((e) => e.role === 'balance')).toBe(false);
  });
});

const exerciseById = (id: string) => domainCatalog.exercises.find((e) => e.id === id)!;

describe('carga inicial', () => {
  const home = {
    id: 'casa',
    environment: buildEnvironment([item('dumbbells', { quantity: 2 }), item('mat')]),
  };
  const gym = { id: 'academia', environment: buildEnvironment([item('chest-press')]) };
  const other = { id: 'outra', environment: buildEnvironment([item('chest-press')]) };
  const goblet = exerciseBySlug('goblet-squat');
  const chestPress = exerciseBySlug('machine-chest-press');
  const record = (
    exercise: { id: string },
    loadKg: number,
    recordedAt: string,
    environmentId: string | null,
  ): RecordedLoad => ({
    exerciseId: exercise.id,
    environmentId,
    loadKg,
    recordedAt,
  });

  it('GER-22: sem carga registrada, fica vazia, com a orientação de começar leve', () => {
    expect(initialLoad(goblet, home, domainCatalog, [])).toEqual({
      loadKg: null,
      hint: 'Comece leve, com um peso que permita fazer cerca de 3 repetições a mais.',
    });
  });

  it('GER-22: usa a última carga registrada, mesmo fora de ordem', () => {
    const loads = [
      record(goblet, 16, '2027-03-10T10:00:00.000Z', 'casa'),
      record(goblet, 12, '2027-03-01T10:00:00.000Z', 'casa'),
    ];
    expect(initialLoad(goblet, home, domainCatalog, loads)).toEqual({ loadKg: 16, hint: null });
  });

  it('GER-22: exercício sem carga não recebe carga nem orientação', () => {
    expect(initialLoad(pushUp, home, domainCatalog, [])).toEqual({ loadKg: null, hint: null });
  });

  it('GER-22: carga de máquina só vale no mesmo ambiente; peso livre vale em qualquer um', () => {
    const machine = [record(chestPress, 40, '2027-03-10T10:00:00.000Z', 'academia')];
    expect(initialLoad(chestPress, gym, domainCatalog, machine).loadKg).toBe(40);
    expect(initialLoad(chestPress, other, domainCatalog, machine).loadKg).toBeNull();
    const free = [record(goblet, 14, '2027-03-10T10:00:00.000Z', 'academia')];
    expect(initialLoad(goblet, home, domainCatalog, free).loadKg).toBe(14);
  });

  it('GER-32: com lista de pesos, usa o maior peso da lista que não passa da última carga', () => {
    const env = {
      id: 'casa',
      environment: buildEnvironment([
        item('dumbbells', { quantity: 2, availableLoadsKg: [20, 10, 16, 12] }),
      ]),
    };
    const loads = [record(goblet, 14, '2027-03-10T10:00:00.000Z', 'casa')];
    expect(initialLoad(goblet, env, domainCatalog, loads).loadKg).toBe(12);
    const light = [record(goblet, 8, '2027-03-10T10:00:00.000Z', 'casa')];
    expect(initialLoad(goblet, env, domainCatalog, light).loadKg).toBe(10);
  });

  it('GER-32: nunca passa da carga máxima do ambiente', () => {
    const env = {
      id: 'casa',
      environment: buildEnvironment([item('dumbbells', { quantity: 2, maxLoadKg: 15 })]),
    };
    const loads = [record(goblet, 20, '2027-03-10T10:00:00.000Z', 'casa')];
    expect(initialLoad(goblet, env, domainCatalog, loads).loadKg).toBe(15);
    const listed = {
      id: 'casa',
      environment: buildEnvironment([
        item('dumbbells', { quantity: 2, maxLoadKg: 15, availableLoadsKg: [10, 12, 16, 20] }),
      ]),
    };
    expect(initialLoad(goblet, listed, domainCatalog, loads).loadKg).toBe(12);
  });
});
