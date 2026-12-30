import { generatorConfig } from './config';

describe('configuração do gerador', () => {
  it('GER-17: a prescrição inicial segue a tabela 6.3', () => {
    expect(generatorConfig.prescription).toEqual({
      strength: {
        reps: { min: 4, max: 6 },
        sets: { min: 3, max: 5 },
        rest: { min: 150, max: 180 },
      },
      hypertrophy: {
        reps: { min: 8, max: 12 },
        sets: { min: 3, max: 4 },
        rest: { min: 60, max: 120 },
      },
      endurance: {
        reps: { min: 15, max: 20 },
        sets: { min: 2, max: 3 },
        rest: { min: 30, max: 60 },
      },
      weight_loss: {
        reps: { min: 10, max: 15 },
        sets: { min: 2, max: 4 },
        rest: { min: 45, max: 75 },
      },
      general_health: {
        reps: { min: 8, max: 15 },
        sets: { min: 2, max: 3 },
        rest: { min: 60, max: 90 },
      },
    });
  });

  it('GER-05: a divisão segue a tabela 6.1 inteira', () => {
    const { beginner, experienced } = generatorConfig.split;
    expect(beginner).toEqual({
      1: ['full_body'],
      2: ['full_body', 'full_body'],
      3: ['full_body', 'full_body', 'full_body'],
      4: ['upper', 'lower', 'upper', 'lower'],
      5: ['upper', 'lower', 'upper', 'lower', 'full_body_light'],
      6: ['upper', 'lower', 'cardio_mobility', 'upper', 'lower', 'cardio_mobility'],
    });
    expect(experienced).toEqual({
      1: ['full_body'],
      2: ['full_body', 'full_body'],
      3: ['push', 'pull', 'legs'],
      4: ['upper', 'lower', 'upper', 'lower'],
      5: ['upper', 'lower', 'push', 'pull', 'legs'],
      6: ['push', 'pull', 'legs', 'push', 'pull', 'legs'],
    });
  });

  it('GER-10, GER-24: pesos do sorteio do documento (6.2) e das decisões 14, 16, 41 e 44', () => {
    expect(generatorConfig.weights).toEqual({
      base: 1,
      favorite: 2,
      priorityMuscle: 1.5,
      usedInPreviousPlan: 0.4,
      highImpactRisk: 0.3,
      usedEarlierThisWeek: 0.25,
      withoutMat: 0.5,
      belowCoverageTarget: 1.5,
      style: { balancedLoaded: 1.5, weightsLoaded: 2, calisthenicsBodyweight: 2 },
    });
    expect(generatorConfig.olderAdultAge).toBe(60);
    expect(generatorConfig.highBmi).toBe(30);
  });

  it('GER-11: aquecimento de 5 min, troca de 60 s, 4 s por repetição e tolerância de 10%', () => {
    expect(generatorConfig.time).toEqual({
      // Só a conversão do tempo escolhido (em minutos) para segundos.
      secondsPerMinute: 60,
      warmupSeconds: 300,
      changeoverSeconds: 60,
      secondsPerRep: 4,
      unilateralFactor: 2,
      tolerance: 0.1,
    });
  });

  it('COB-01, COB-03: principal vale 1, secundário 0,5; meta de 4 pontos; puxar é essencial para costas e bíceps', () => {
    expect(generatorConfig.coverage).toEqual({
      primary: 1,
      secondary: 0.5,
      weeklyTarget: 4,
      essentialPatterns: {
        back: ['horizontal_pull', 'vertical_pull'],
        biceps: ['horizontal_pull', 'vertical_pull'],
      },
      suggestionsPerMuscle: 2,
    });
    expect(generatorConfig.environmentSuggestions).toBe(3);
  });
});
