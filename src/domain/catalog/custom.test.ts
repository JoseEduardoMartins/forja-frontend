import { equipmentBySlug, exerciseBySlug, muscleId } from '../../../tests/builders/domain';
import {
  CUSTOM_EXERCISE_LIMITS,
  CUSTOM_EXERCISE_MESSAGES,
  emptyCustomForm,
  formFromExercise,
  parseCustomExercise,
  toggleMuscle,
  type CustomExerciseForm,
} from './custom';

const valid = (overrides: Partial<CustomExerciseForm> = {}): CustomExerciseForm => ({
  ...emptyCustomForm(),
  name: 'Elevação de quadril no sofá',
  movementPattern: 'hinge',
  difficulty: '1',
  impact: 'low',
  primaryMuscleIds: [muscleId('glutes')],
  ...overrides,
});

describe('exercício próprio: campos (decisão 92)', () => {
  it('CAT-15: começa com repetições ligadas e sem equipamento (corpo e chão)', () => {
    const form = emptyCustomForm();
    expect(form).toMatchObject({ reps: true, time: false, load: false, equipmentIds: [] });
    expect(form.name).toBe('');
  });

  it('CAT-15: um formulário completo vira o rascunho gravável', () => {
    const result = parseCustomExercise(
      valid({
        name: '  Elevação de quadril no sofá  ',
        secondaryMuscleIds: [muscleId('hamstrings')],
        load: true,
        loadMode: 'added',
        equipmentIds: [equipmentBySlug('dumbbells').id],
        avoidAreas: ['knee'],
        instructions: 'Costas no sofá, pés no chão.',
      }),
    );
    expect(result).toEqual({
      ok: true,
      draft: {
        name: 'Elevação de quadril no sofá',
        instructions: 'Costas no sofá, pés no chão.',
        movementPattern: 'hinge',
        difficulty: 1,
        impact: 'low',
        tracksReps: true,
        tracksTime: false,
        tracksLoad: true,
        loadMode: 'added',
        muscles: [
          { muscleGroupId: muscleId('glutes'), role: 'primary' },
          { muscleGroupId: muscleId('hamstrings'), role: 'secondary' },
        ],
        equipmentIds: [equipmentBySlug('dumbbells').id],
        contraindications: ['knee'],
      },
    });
  });

  it.each<[string, Partial<CustomExerciseForm>, keyof typeof CUSTOM_EXERCISE_MESSAGES]>([
    ['sem nome', { name: '   ' }, 'name'],
    ['nome longo', { name: 'a'.repeat(CUSTOM_EXERCISE_LIMITS.name + 1) }, 'name'],
    ['sem padrão', { movementPattern: null }, 'movementPattern'],
    ['sem dificuldade', { difficulty: null }, 'difficulty'],
    ['sem impacto', { impact: null }, 'impact'],
    ['sem músculo principal', { primaryMuscleIds: [] }, 'muscles'],
    ['sem repetições nem tempo', { reps: false, time: false }, 'controls'],
    [
      'instruções longas',
      { instructions: 'a'.repeat(CUSTOM_EXERCISE_LIMITS.instructions + 1) },
      'instructions',
    ],
  ])('CAT-16: recusa %s com a mensagem do campo', (_, overrides, field) => {
    const result = parseCustomExercise(valid(overrides));
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors[field]).toBe(CUSTOM_EXERCISE_MESSAGES[field]);
  });

  it('CAT-16: aceita os limites exatos de nome e instruções', () => {
    const result = parseCustomExercise(
      valid({
        name: 'a'.repeat(CUSTOM_EXERCISE_LIMITS.name),
        instructions: 'b'.repeat(CUSTOM_EXERCISE_LIMITS.instructions),
      }),
    );
    expect(result.ok).toBe(true);
  });

  it('CAT-16: com a carga desligada, o significado da carga volta ao padrão "total"', () => {
    const result = parseCustomExercise(valid({ load: false, loadMode: 'assisted' }));
    expect(result.ok && result.draft.loadMode).toBe('total');
  });

  it('CAT-15: um músculo é principal ou secundário, nunca os dois', () => {
    const glutes = muscleId('glutes');
    let form = valid({ primaryMuscleIds: [], secondaryMuscleIds: [glutes] });
    form = toggleMuscle(form, glutes, 'primary');
    expect(form.primaryMuscleIds).toEqual([glutes]);
    expect(form.secondaryMuscleIds).toEqual([]);
    form = toggleMuscle(form, glutes, 'secondary');
    expect(form.primaryMuscleIds).toEqual([]);
    expect(form.secondaryMuscleIds).toEqual([glutes]);
    form = toggleMuscle(form, glutes, 'secondary');
    expect(form.secondaryMuscleIds).toEqual([]);
  });

  it('CAT-17: editar parte do exercício gravado e volta ao mesmo rascunho', () => {
    const base = parseCustomExercise(
      valid({
        secondaryMuscleIds: [muscleId('hamstrings')],
        time: true,
        equipmentIds: [equipmentBySlug('mat').id],
        avoidAreas: ['lower_back'],
      }),
    );
    if (!base.ok) throw new Error('rascunho inválido');
    const stored = {
      ...exerciseBySlug('glute-bridge'),
      ...base.draft,
      contraindications: base.draft.contraindications,
      equipmentOptions: [
        [{ optionGroup: 1, equipmentId: equipmentBySlug('mat').id, minQuantity: 1 }],
      ],
    };
    expect(parseCustomExercise(formFromExercise(stored))).toEqual(base);
  });
});
