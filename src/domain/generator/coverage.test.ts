import {
  buildEnvironment,
  buildExercise,
  domainCatalog,
  equipmentBySlug,
  muscleId,
  TEMPLATE_SLUGS,
  templateEnvironment,
} from '../../../tests/builders/domain';
import { availableExercises } from '../environment/availability';
import type { MuscleSlug } from '../types';
import { assessCoverage, coverageWarning, weeklyPoints } from './coverage';

const ALL: MuscleSlug[] = [
  'chest',
  'back',
  'shoulders',
  'biceps',
  'triceps',
  'abs',
  'lower_back',
  'glutes',
  'quads',
  'hamstrings',
  'calves',
];

const pushUp = buildExercise({
  movementPattern: 'horizontal_push',
  muscles: [
    { muscleGroupId: muscleId('chest'), role: 'primary' },
    { muscleGroupId: muscleId('triceps'), role: 'secondary' },
  ],
});

const coverageOf = (slug: string, points: Record<MuscleSlug, number> | null = null) => {
  const environment = templateEnvironment(slug);
  return assessCoverage(
    domainCatalog,
    environment,
    availableExercises(domainCatalog, environment),
    points,
  );
};
const status = (coverage: ReturnType<typeof coverageOf>, muscle: MuscleSlug) =>
  coverage.find((c) => c.muscle === muscle)!;

describe('pontos da semana', () => {
  it('COB-01: 3 séries valem 3 para o principal (peito) e 1,5 para o secundário (tríceps)', () => {
    const points = weeklyPoints([{ exercise: pushUp, sets: 3 }], domainCatalog);
    expect(points.chest).toBe(3);
    expect(points.triceps).toBe(1.5);
    expect(points.back).toBe(0);
  });

  it('COB-01: os pontos somam entre exercícios e dias', () => {
    const points = weeklyPoints(
      [
        { exercise: pushUp, sets: 3 },
        { exercise: pushUp, sets: 2 },
      ],
      domainCatalog,
    );
    expect(points.chest).toBe(5);
    expect(points.triceps).toBe(2.5);
  });

  it('COB-04: os 11 grupos aparecem nos pontos, mesmo sem exercício', () => {
    expect(Object.keys(weeklyPoints([], domainCatalog)).sort()).toEqual([...ALL].sort());
  });
});

describe('cobertura do ambiente', () => {
  it('COB-03: só com colchonete, costas e bíceps não são good, por falta de puxar', () => {
    const coverage = coverageOf('body-and-mat');
    for (const muscle of ['back', 'biceps'] as const) {
      expect(status(coverage, muscle).status).not.toBe('good');
      expect(status(coverage, muscle).gap).toBe('missing_pattern');
    }
    expect(status(coverage, 'chest').status).toBe('good');
  });

  it('COB-03, COB-05: o aviso explica e sugere barra fixa ou elástico', () => {
    const coverage = coverageOf('body-and-mat');
    const suggested = status(coverage, 'back').suggestedEquipmentIds;
    const pullUpBar = equipmentBySlug('pull-up-bar').id;
    const band = equipmentBySlug('resistance-band').id;
    expect(suggested.some((id) => id === pullUpBar || id === band)).toBe(true);
    const warning = coverageWarning(coverage, domainCatalog)!;
    expect(warning).toMatch(
      /^Costas e bíceps terão menos estímulo neste ambiente\. .+ ampliariam as opções\.$/,
    );
    expect(status(coverage, 'back').reason).toBe(
      'Faltam movimentos de puxar para costas neste ambiente.',
    );
  });

  it('COB-03: remada com elástico já dá o movimento de puxar a costas e bíceps (bíceps como secundário)', () => {
    const coverage = coverageOf('home-accessories');
    expect(status(coverage, 'back').status).toBe('good');
    expect(status(coverage, 'biceps').status).toBe('good');
  });

  it('COB-04: os 11 grupos aparecem em todo modelo de ambiente, mesmo os none', () => {
    for (const slug of TEMPLATE_SLUGS) {
      expect(coverageOf(slug).map((c) => c.muscle)).toEqual(
        domainCatalog.muscleGroups.map((m) => m.slug),
      );
    }
  });

  it('COB-04, COB-05: grupo sem nenhum exercício é none, com motivo', () => {
    const coverage = assessCoverage(domainCatalog, buildEnvironment(), [pushUp]);
    expect(coverage).toHaveLength(11);
    const back = status(coverage, 'back');
    expect(back).toMatchObject({ status: 'none', gap: 'no_exercise' });
    expect(back.reason).toBe(
      'Nenhum exercício disponível neste ambiente trabalha costas como músculo principal.',
    );
  });

  it('COB-05: todo grupo não good traz motivo; good não traz', () => {
    for (const slug of TEMPLATE_SLUGS) {
      for (const c of coverageOf(slug)) {
        if (c.status === 'good') expect(c.reason).toBeNull();
        else expect(c.reason).toEqual(expect.any(String));
      }
    }
  });

  it('COB-03: academia completa tem opção boa para os 11 grupos e nenhum aviso', () => {
    const coverage = coverageOf('full-gym');
    expect(coverage.filter((c) => c.status !== 'good')).toEqual([]);
    expect(coverageWarning(coverage, domainCatalog)).toBeNull();
  });
});

describe('cobertura da semana', () => {
  it('COB-02: abaixo de 4 pontos é limited, com os pontos no motivo; 4 ou mais é good', () => {
    const points = Object.fromEntries(ALL.map((m) => [m, 4])) as Record<MuscleSlug, number>;
    points.chest = 2.5;
    const coverage = coverageOf('full-gym', points);
    expect(status(coverage, 'chest')).toMatchObject({
      status: 'limited',
      gap: 'below_target',
      points: 2.5,
    });
    expect(status(coverage, 'chest').reason).toBe('Peito recebe 2,5 de 4 pontos na semana.');
    expect(status(coverage, 'triceps')).toMatchObject({ status: 'good', points: 4 });
  });

  it('COB-02: falta de opção vence a falta de pontos no motivo', () => {
    const points = Object.fromEntries(ALL.map((m) => [m, 0])) as Record<MuscleSlug, number>;
    const coverage = coverageOf('body-and-mat', points);
    expect(status(coverage, 'back').gap).toBe('missing_pattern');
    expect(status(coverage, 'chest').gap).toBe('below_target');
  });
});
