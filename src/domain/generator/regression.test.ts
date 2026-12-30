import { templateEnvironment } from '../../../tests/builders/domain';
import {
  buildGeneratorInput,
  generatePlan,
  inEnvironment,
  slugOf,
} from '../../../tests/builders/generator';
import { generatorConfig } from './config';

const slugs = (plan: ReturnType<typeof generatePlan>) =>
  plan.days.map((d) => [d.kind, ...d.exercises.map((e) => slugOf(e.exerciseId))]);

describe('regressão do gerador (forja-gen/1)', () => {
  it('GER-26: o plano guarda a semente, a versão do gerador e a entrada usada', () => {
    const input = buildGeneratorInput({ daysPerWeek: 2 });
    const plan = generatePlan(input, 'guardada');
    expect(plan.seed).toBe('guardada');
    expect(plan.generatorVersion).toBe(generatorConfig.version);
    expect(plan.generationInput).toEqual(input);
    // A entrada vai para `generation_input` (JSON): nada se perde na ida e volta.
    expect(JSON.parse(JSON.stringify(plan.generationInput))).toEqual(input);
  });

  it('GER-01: a mesma entrada e semente, guardadas no plano, reproduzem o mesmo plano', () => {
    const plan = generatePlan({ daysPerWeek: 4 }, 'reproduzir');
    expect(generatePlan(JSON.parse(JSON.stringify(plan.generationInput)), plan.seed)).toEqual(plan);
  });

  // Exemplos revisados à mão. Mudou o resultado? Ou é erro, ou a mudança exige versão nova.
  it('GER-01: academia parcial, intermediário, hipertrofia, 3 dias, semente regressao-1', () => {
    const plan = generatePlan(
      { level: 'intermediate', daysPerWeek: 3, goal: 'hypertrophy' },
      'regressao-1',
    );
    expect(slugs(plan)).toEqual([
      [
        'push',
        'close-grip-push-up',
        'knee-close-grip-push-up',
        'dumbbell-shoulder-press',
        'dumbbell-kickback',
        'dumbbell-lateral-raise',
      ],
      [
        'pull',
        'negative-pull-up',
        'barbell-bent-over-row',
        'hamstring-bridge',
        'cable-biceps-curl',
        'dead-bug',
      ],
      [
        'legs',
        'goblet-squat',
        'glute-bridge',
        'bulgarian-split-squat',
        'standing-calf-raise',
        'machine-calf-raise',
        'plank-leg-lift',
      ],
    ]);
    expect(plan.days.map((d) => d.estimatedSeconds)).toEqual([2280, 2220, 2580]);
  });

  it('GER-01: só colchonete, iniciante, saúde geral, 2 dias, semente regressao-2', () => {
    const plan = generatePlan(
      {
        level: 'beginner',
        daysPerWeek: 2,
        goal: 'general_health',
        dayEnvironments: inEnvironment(templateEnvironment('body-and-mat')),
      },
      'regressao-2',
    );
    expect(slugs(plan)).toEqual([
      [
        'full_body',
        'half-squat',
        'knee-push-up',
        'bodyweight-good-morning',
        'bird-dog',
        'clamshell',
      ],
      [
        'full_body',
        'bodyweight-squat',
        'wall-push-up',
        'hamstring-bridge',
        'bicycle-crunch',
        'prone-t-raise',
      ],
    ]);
    expect(plan.days.map((d) => d.estimatedSeconds)).toEqual([1542, 1450]);
  });
});
