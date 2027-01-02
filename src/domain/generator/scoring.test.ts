import {
  buildEnvironment,
  domainCatalog,
  exerciseBySlug,
  item,
  muscleId,
} from '../../../tests/builders/domain';
import { bodyMassIndex } from '../profile/bmi';
import type { Environment, Exercise } from '../types';
import { exerciseWeight, scoreFactors, type ScoreContext } from './scoring';

const bare = buildEnvironment([]);
const withMat = buildEnvironment([item('mat')]);
const gym = buildEnvironment([
  item('dumbbells', { quantity: 2 }),
  item('mat'),
  item('barbell'),
  item('squat-rack'),
]);

const context = (
  input: Partial<ScoreContext['input']> = {},
  environment: Environment = withMat,
  rest: Partial<Omit<ScoreContext, 'input'>> = {},
): ScoreContext => ({
  catalog: domainCatalog,
  environment,
  input: {
    age: 30,
    weightKg: 70,
    heightCm: 175,
    trainingStyle: 'calisthenics',
    favoriteExerciseIds: [],
    priorityMuscleIds: [],
    previousPlanExerciseIds: [],
    ...input,
  },
  usedThisWeek: new Set(),
  belowTarget: new Set(),
  ...rest,
});

// Agachamento livre: sem carga e sem colchonete; com estilo "calistenia" fica com o fator de estilo.
const neutral = (e: Exercise) => exerciseWeight(e, context({ trainingStyle: 'balanced' }));
const squat = exerciseBySlug('bodyweight-squat');
const pushUp = exerciseBySlug('push-up');
const jumpSquat = exerciseBySlug('jump-squat');
const crunch = exerciseBySlug('crunch');
const goblet = exerciseBySlug('goblet-squat');

describe('pontuação do sorteio', () => {
  it('GER-10: sem nenhum fator, o peso é a base 1,0', () => {
    expect(neutral(squat)).toBe(1);
  });

  it('GER-10: os pesos se multiplicam (favorito × músculo prioritário = 3)', () => {
    const quads = muscleId('quads');
    const ctx = context({
      trainingStyle: 'balanced',
      favoriteExerciseIds: [squat.id],
      priorityMuscleIds: [quads],
    });
    expect(exerciseWeight(squat, ctx)).toBe(3);
  });

  it('GER-24: usado no plano anterior × 0,4', () => {
    const ctx = context({ trainingStyle: 'balanced', previousPlanExerciseIds: [squat.id] });
    expect(exerciseWeight(squat, ctx)).toBeCloseTo(0.4);
  });

  it('GER-24: alto impacto × 0,3 a partir de 60 anos completos; aos 59, não', () => {
    expect(exerciseWeight(jumpSquat, context({ trainingStyle: 'balanced', age: 60 }))).toBeCloseTo(
      0.3,
    );
    expect(exerciseWeight(jumpSquat, context({ trainingStyle: 'balanced', age: 59 }))).toBe(1);
    expect(exerciseWeight(squat, context({ trainingStyle: 'balanced', age: 60 }))).toBe(1);
  });

  it('GER-09: com 1,70 m, 86,6 kg ainda não chega a IMC 30; 86,7 kg chega e reduz o alto impacto', () => {
    expect(bodyMassIndex(86.6, 170)!).toBeLessThan(30);
    expect(bodyMassIndex(86.7, 170)!).toBeGreaterThanOrEqual(30);
    const at = (weightKg: number) =>
      exerciseWeight(jumpSquat, context({ trainingStyle: 'balanced', weightKg, heightCm: 170 }));
    expect(at(86.6)).toBe(1);
    expect(at(86.7)).toBeCloseTo(0.3);
  });

  it('GER-09: sem peso ou altura, o IMC não é calculado e não reduz nada', () => {
    expect(bodyMassIndex(null, 170)).toBeNull();
    expect(bodyMassIndex(80, null)).toBeNull();
    // Altura zero daria IMC infinito: nenhum valor do domínio é infinito (prompt de testes, 5).
    expect(bodyMassIndex(80, 0)).toBeNull();
    expect(exerciseWeight(jumpSquat, context({ trainingStyle: 'balanced', weightKg: null }))).toBe(
      1,
    );
  });

  it('AMB-05: sem colchonete, exercício deitado ou ajoelhado continua no sorteio com peso × 0,5', () => {
    const bal = { trainingStyle: 'balanced' as const };
    expect(exerciseWeight(crunch, context(bal, bare))).toBeCloseTo(0.5);
    expect(exerciseWeight(crunch, context(bal, withMat))).toBe(1);
  });

  it('GER-29: equilibrado com equipamento: exercício com carga × 1,5; peso do corpo continua 1', () => {
    const ctx = context({ trainingStyle: 'balanced' }, gym);
    expect(exerciseWeight(goblet, ctx)).toBeCloseTo(1.5);
    expect(exerciseWeight(squat, ctx)).toBe(1);
  });

  it('GER-29: pesos: exercício com carga × 2', () => {
    expect(exerciseWeight(goblet, context({ trainingStyle: 'weights' }, gym))).toBe(2);
  });

  it('GER-29: calistenia prioriza exercício sem carga (× 2), mesmo na academia', () => {
    const ctx = context({ trainingStyle: 'calisthenics' }, gym);
    expect(exerciseWeight(pushUp, ctx)).toBe(2);
    expect(exerciseWeight(goblet, ctx)).toBe(1);
  });

  it('GER-30: exercício já usado em outro dia da semana × 0,25 (decisão 41)', () => {
    const ctx = context({ trainingStyle: 'balanced' }, withMat, {
      usedThisWeek: new Set([squat.id]),
    });
    expect(exerciseWeight(squat, ctx)).toBeCloseTo(0.25);
  });

  it('COB-02: grupo abaixo de 4 pontos na semana: exercício com ele como principal × 1,5', () => {
    const ctx = context({ trainingStyle: 'balanced' }, withMat, {
      belowTarget: new Set(['quads'] as const),
    });
    expect(exerciseWeight(squat, ctx)).toBeCloseTo(1.5);
    expect(scoreFactors(pushUp, ctx).map(([f]) => f)).not.toContain('belowCoverageTarget');
  });
});
