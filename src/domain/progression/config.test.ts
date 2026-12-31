import { progressionConfig } from './config';

describe('configuração da progressão', () => {
  // Valores dos documentos (seção 7 do original, 5 da continuação) e das decisões 17, 18, 19 e 43.
  it('PRO-01 a PRO-34: os números vêm dos documentos', () => {
    expect(progressionConfig).toEqual({
      version: 'forja-prog/1',
      consecutiveSessions: 2,
      minCompletedRatio: 0.5,
      majorityRatio: 0.5,
      loadPrecision: 100,
      reps: { step: 2, ceiling: 20 },
      time: { step: 5, isometricCeilingSeconds: 60 },
      repsAndTime: { secondsStep: 5, secondsCeiling: 30, repsStep: 1, repsCeiling: 5 },
      cardio: { increaseRatio: 0.1, secondsPerMinute: 60 },
      load: {
        maxJumpRatio: 0.1,
        bigJumpExtraReps: 2,
        bigJumpExtraSeconds: 5,
        decreaseMinRatio: 0.05,
        decreaseMaxRatio: 0.1,
      },
      epsilon: 1e-9,
    });
  });
});
