import { domainCatalog } from '../../../tests/builders/domain';
import { generatePlan } from '../../../tests/builders/generator';
import { eligibleExercises } from './filter';
import { primaryMuscles } from './slots';
import { swapExercise } from './swap';

const byId = (id: string) => domainCatalog.exercises.find((e) => e.id === id)!;

describe('trocar exercício', () => {
  const plan = generatePlan({ daysPerWeek: 3 });
  const day = plan.days[0]!;
  const current = byId(day.exercises[0]!.exerciseId);

  it('GER-28: sorteia outro exercício do mesmo padrão e músculo, disponível no ambiente e fora do dia', () => {
    const pool = new Set(
      eligibleExercises(
        domainCatalog,
        plan.generationInput.dayEnvironments[0]!.environment,
        plan.generationInput,
      ).map((e) => e.id),
    );
    for (const seed of ['a', 'b', 'c', 'd', 'e']) {
      const result = swapExercise(plan, 0, 0, domainCatalog, seed);
      if (!result.ok) throw new Error(result.message);
      const swapped = byId(result.exercise.exerciseId);
      expect(swapped.movementPattern).toBe(current.movementPattern);
      expect(
        primaryMuscles(swapped, domainCatalog).some((m) =>
          primaryMuscles(current, domainCatalog).includes(m),
        ),
      ).toBe(true);
      expect(pool.has(swapped.id)).toBe(true);
      expect(day.exercises.map((e) => e.exerciseId)).not.toContain(swapped.id);
      expect(result.exercise.role).toBe(day.exercises[0]!.role);
    }
  });

  it('GER-28: mesma semente, mesma troca; o plano não muda', () => {
    const before = JSON.stringify(plan);
    expect(swapExercise(plan, 0, 0, domainCatalog, 'x')).toEqual(
      swapExercise(plan, 0, 0, domainCatalog, 'x'),
    );
    expect(JSON.stringify(plan)).toBe(before);
  });

  it('GER-28: sem alternativa, avisa em vez de trocar por outro padrão', () => {
    const others = domainCatalog.exercises
      .filter((e) => e.movementPattern === current.movementPattern && e.id !== current.id)
      .map((e) => e.id);
    const blocked = {
      ...plan,
      generationInput: { ...plan.generationInput, blockedExerciseIds: others },
    };
    expect(swapExercise(blocked, 0, 0, domainCatalog, 'x')).toEqual({
      ok: false,
      message: 'Não há outro exercício parecido disponível neste ambiente.',
    });
  });

  it.each([
    ['dia que não existe', 9, 0],
    ['posição que não existe', 0, 99],
  ])('GER-28: %s responde que o exercício não foi encontrado', (_title, dayIndex, position) => {
    expect(swapExercise(plan, dayIndex, position, domainCatalog, 'x')).toEqual({
      ok: false,
      message: 'Exercício não encontrado.',
    });
  });

  it('GER-28: com menos ambientes que dias, o dia usa o ambiente do rodízio', () => {
    expect(plan.generationInput.dayEnvironments).toHaveLength(1);
    const last = plan.days.length - 1;
    expect(last).toBeGreaterThan(0);
    const result = swapExercise(plan, last, 0, domainCatalog, 'x');
    expect(result.ok).toBe(true);
  });
});
