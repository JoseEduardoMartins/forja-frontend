import { buildExercise, catalogExercises } from '../builders/domain';

const patterns = [
  'squat',
  'hinge',
  'lunge',
  'horizontal_push',
  'vertical_push',
  'horizontal_pull',
  'vertical_pull',
  'isolation',
  'core',
  'cardio',
  'mobility',
];

describe('catálogo no formato do domínio', () => {
  it('ARQ-05: todo exercício do catálogo embutido tem exatamente os campos do tipo do domínio', () => {
    const expected = Object.keys(buildExercise()).sort();
    for (const exercise of catalogExercises) {
      expect(Object.keys(exercise).sort()).toEqual(expected);
    }
  });

  it('ARQ-05: os valores fechados do catálogo cabem nos tipos do domínio', () => {
    for (const e of catalogExercises) {
      expect(patterns).toContain(e.movementPattern);
      expect([1, 2, 3]).toContain(e.difficulty);
      expect(['low', 'medium', 'high']).toContain(e.impact);
      expect(['added', 'total', 'per_side', 'assisted']).toContain(e.loadMode);
      expect(['small', 'normal']).toContain(e.spaceRequired);
      for (const group of e.equipmentOptions) {
        expect(group.length).toBeGreaterThan(0);
        expect(new Set(group.map((item) => item.optionGroup)).size).toBe(1);
      }
    }
  });
});
