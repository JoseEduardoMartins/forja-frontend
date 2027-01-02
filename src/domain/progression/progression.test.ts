import {
  buildExercise,
  buildPrescription,
  domainCatalog,
  equipmentBySlug,
  exerciseBySlug,
  item,
} from '../../../tests/builders/domain';
import {
  environmentFor,
  history,
  progressionOptions,
  session,
} from '../../../tests/builders/progression';
import type { Exercise, Prescription } from '../types';
import { applySuggestion } from './apply';
import { suggestProgression } from './suggest';
import type { RecentSession } from './types';

// Base do documento: supino, 3 × 8–12, 40 kg, passo de 2,5 kg; uma sessão, esforço "Ideal".
const bench = exerciseBySlug('barbell-bench-press');
const benchPlan = (overrides: Partial<Prescription> = {}) =>
  buildPrescription({ reps: { min: 8, max: 12 }, loadKg: 40, loadMode: 'total', ...overrides });
const benchEnv = (load = {}) => environmentFor(bench, { loadStepKg: 2.5, ...load });

function suggest(
  exercise: Exercise,
  plan: Prescription,
  sessions: RecentSession[],
  environment = environmentFor(exercise),
  overrides = {},
) {
  return suggestProgression(
    plan,
    history(...sessions),
    progressionOptions(exercise, environment, overrides),
  );
}
const onBench = (sessions: RecentSession[], plan = benchPlan(), load = {}) =>
  suggest(bench, plan, sessions, benchEnv(load));

describe('regras de decisão (seção 7)', () => {
  it('PRO-01: 12, 12, 12: aumenta para 42,5 kg e a meta volta a 8', () => {
    expect(onBench([session(benchPlan(), [12, 12, 12])])).toMatchObject({
      action: 'increase',
      variable: 'load',
      currentValue: 40,
      suggestedValue: 42.5,
      goal: { variable: 'reps', value: 8 },
      reasonCode: 'all_at_max',
    });
  });

  it('PRO-02: 12, 12, 11: mantém', () => {
    expect(onBench([session(benchPlan(), [12, 12, 11])])).toMatchObject({ action: 'maintain' });
  });

  it('PRO-03: 12, 12, 12 com "Pesado": mantém', () => {
    const s = session(benchPlan(), [12, 12, 12], { effort: 'hard' });
    expect(onBench([s])).toMatchObject({ action: 'maintain' });
  });

  it('PRO-04: 8, 8, 8 "Leve" em 1 sessão: mantém', () => {
    const s = session(benchPlan(), [8, 8, 8], { effort: 'easy' });
    expect(onBench([s])).toMatchObject({ action: 'maintain' });
  });

  it('PRO-05: 8, 8, 8 "Leve" em 2 sessões seguidas: aumenta para 42,5 kg', () => {
    const easy = () => session(benchPlan(), [8, 8, 8], { effort: 'easy' });
    expect(onBench([easy(), easy()])).toMatchObject({
      action: 'increase',
      suggestedValue: 42.5,
      reasonCode: 'easy_twice',
    });
  });

  it('PRO-06: 7, 7, 8 "Pesado": reduz para 37,5 kg', () => {
    const s = session(benchPlan(), [7, 7, 8], { effort: 'hard' });
    expect(onBench([s])).toMatchObject({
      action: 'decrease',
      variable: 'load',
      suggestedValue: 37.5,
      reasonCode: 'below_min_hard',
    });
  });

  it('PRO-06: "maioria" é mais da metade; metade abaixo do mínimo não reduz', () => {
    const plan = benchPlan({ sets: 4 });
    const half = session(plan, [7, 7, 12, 12], { effort: 'hard' });
    expect(onBench([half], plan)).toMatchObject({ action: 'maintain' });
    const most = session(plan, [7, 7, 7, 12], { effort: 'hard' });
    expect(onBench([most], plan)).toMatchObject({ action: 'decrease' });
  });

  it('PRO-07: 7, 7, 8 "Ideal" em 1 sessão: mantém', () => {
    expect(onBench([session(benchPlan(), [7, 7, 8])])).toMatchObject({ action: 'maintain' });
  });

  it('PRO-08: 7, 7, 8 "Ideal" em 2 sessões seguidas: reduz para 37,5 kg', () => {
    const below = () => session(benchPlan(), [7, 7, 8]);
    expect(onBench([below(), below()])).toMatchObject({
      action: 'decrease',
      suggestedValue: 37.5,
      reasonCode: 'below_min_twice',
    });
  });

  it('PRO-09: 12, 12, 12 com dor: troca, nunca aumenta, e recomenda parar e procurar um profissional', () => {
    const result = onBench([session(benchPlan(), [12, 12, 12], { hadPain: true, effort: 'easy' })]);
    expect(result).toMatchObject({ action: 'swap', reasonCode: 'pain', suggestedValue: null });
    expect(result!.message).toMatch(/pare/i);
    expect(result!.message).toMatch(/profissional/);
  });

  it('PRO-10: 1 de 3 séries concluída: mantém por dados insuficientes', () => {
    expect(onBench([session(benchPlan(), [12, null, null])])).toMatchObject({
      action: 'maintain',
      reasonCode: 'insufficient_data',
    });
  });

  it('PRO-11: 2 de 4 séries concluídas não é dado insuficiente', () => {
    const plan = benchPlan({ sets: 4 });
    const result = onBench([session(plan, [7, 7, null, null], { effort: 'hard' })], plan);
    expect(result!.reasonCode).not.toBe('insufficient_data');
    expect(result).toMatchObject({ action: 'decrease' });
  });

  it('PRO-12: 2 de 3 concluídas em 12, 12: não aumenta', () => {
    expect(onBench([session(benchPlan(), [12, 12, null])])!.action).not.toBe('increase');
  });
});

describe('o que muda primeiro (tabela da seção 7)', () => {
  const pushUp = exerciseBySlug('push-up');
  const reps = (min: number, max: number) => buildPrescription({ reps: { min, max } });

  it('PRO-13: só repetições, 10–15, todas em 15: nova faixa 12–17', () => {
    const plan = reps(10, 15);
    const result = suggest(pushUp, plan, [session(plan, [15, 15, 15])]);
    expect(result).toMatchObject({
      action: 'increase',
      variable: 'reps',
      currentValue: 15,
      suggestedValue: 17,
    });
    const applied = applySuggestion(
      { exerciseId: pushUp.id, prescription: plan },
      result!,
      domainCatalog,
      {
        goal: 'hypertrophy',
        level: 'intermediate',
        age: 30,
      },
    );
    expect(applied.prescription.reps).toEqual({ min: 12, max: 17 });
  });

  it('PRO-14 e PRO-37: só repetições, 15–20, todas em 20: próximo nível da família', () => {
    const plan = reps(15, 20);
    const env = environmentFor(pushUp, {}, [item('flat-bench')]);
    expect(suggest(pushUp, plan, [session(plan, [20, 20, 20])], env)).toMatchObject({
      action: 'harder_variation',
      suggestedExerciseId: exerciseBySlug('feet-elevated-push-up').id,
    });
    const knee = exerciseBySlug('knee-push-up');
    expect(suggest(knee, plan, [session(plan, [20, 20, 20])])).toMatchObject({
      action: 'harder_variation',
      suggestedExerciseId: pushUp.id,
    });
  });

  it('PRO-15: só tempo, 30–45 s, todas em 45 s: nova faixa 35–50 s', () => {
    const hold = buildExercise({ tracksReps: false, tracksTime: true, movementPattern: 'core' });
    const plan = buildPrescription({ reps: null, seconds: { min: 30, max: 45 } });
    const result = suggest(hold, plan, [session(plan, [45, 45, 45])]);
    expect(result).toMatchObject({
      action: 'increase',
      variable: 'time',
      currentValue: 45,
      suggestedValue: 50,
    });
    const applied = applySuggestion(
      { exerciseId: hold.id, prescription: plan },
      result!,
      domainCatalog,
      {
        goal: 'hypertrophy',
        level: 'intermediate',
        age: 30,
      },
    );
    expect(applied.prescription.seconds).toEqual({ min: 35, max: 50 });
  });

  const plank = exerciseBySlug('plank');
  const plankPlan = (r: number, s: number) =>
    buildPrescription({ reps: { min: r, max: r }, seconds: { min: s, max: s } });
  const profile = { goal: 'hypertrophy', level: 'intermediate', age: 30 } as const;

  it('PRO-16: prancha 4 repetições × 20 s, tudo completo: 4 × 25 s', () => {
    const plan = plankPlan(4, 20);
    const result = suggest(plank, plan, [session(plan, [4, 4, 4])]);
    expect(result).toMatchObject({ action: 'increase', variable: 'time', suggestedValue: 25 });
    const applied = applySuggestion(
      { exerciseId: plank.id, prescription: plan },
      result!,
      domainCatalog,
      profile,
    );
    expect(applied.prescription).toMatchObject({
      reps: { min: 4, max: 4 },
      seconds: { min: 25, max: 25 },
    });
  });

  it('PRO-17: prancha 4 repetições × 30 s, tudo completo: 5 × 30 s', () => {
    const plan = plankPlan(4, 30);
    const result = suggest(plank, plan, [session(plan, [4, 4, 4])]);
    expect(result).toMatchObject({ action: 'increase', variable: 'reps', suggestedValue: 5 });
    const applied = applySuggestion(
      { exerciseId: plank.id, prescription: plan },
      result!,
      domainCatalog,
      profile,
    );
    expect(applied.prescription).toMatchObject({
      reps: { min: 5, max: 5 },
      seconds: { min: 30, max: 30 },
    });
  });

  it('PRO-37: prancha em 5 × 30 s: variação mais difícil da família (decisão 43)', () => {
    const plan = plankPlan(5, 30);
    expect(suggest(plank, plan, [session(plan, [5, 5, 5])])).toMatchObject({
      action: 'harder_variation',
      suggestedExerciseId: exerciseBySlug('plank-shoulder-tap').id,
    });
  });

  it('PRO-18: cardio de 15 min completo: 16 min 30 s, limitado à duração da sessão', () => {
    const bike = exerciseBySlug('stationary-bike');
    const plan = buildPrescription({ sets: 1, reps: null, seconds: { min: 900, max: 900 } });
    const done = [session(plan, [900])];
    expect(suggest(bike, plan, done)).toMatchObject({
      action: 'increase',
      variable: 'time',
      suggestedValue: 990,
    });
    expect(suggest(bike, plan, done, undefined, { sessionMinutes: 16 })).toMatchObject({
      suggestedValue: 960,
    });
    expect(suggest(bike, plan, done, undefined, { sessionMinutes: 15 })).toMatchObject({
      action: 'maintain',
      reasonCode: 'session_limit',
    });
  });

  it('PRO-31: carga + tempo: aumenta a carga e o tempo volta ao mínimo', () => {
    const carry = exerciseBySlug('farmers-walk');
    const plan = buildPrescription({
      reps: null,
      seconds: { min: 30, max: 40 },
      loadKg: 20,
      loadMode: 'per_side',
    });
    const env = environmentFor(carry, { quantity: 2, loadStepKg: 2 });
    expect(suggest(carry, plan, [session(plan, [40, 40, 40])], env)).toMatchObject({
      action: 'increase',
      variable: 'load',
      suggestedValue: 22,
      goal: { variable: 'time', value: 30 },
    });
  });

  it('PRO-32: os três controles: aumenta a carga e mantém tempo e repetições', () => {
    const weighted = buildExercise({
      tracksLoad: true,
      tracksTime: true,
      loadMode: 'total',
      equipmentOptions: [
        [{ optionGroup: 1, equipmentId: equipmentBySlug('dumbbells').id, minQuantity: 1 }],
      ],
    });
    const plan = buildPrescription({
      reps: { min: 4, max: 4 },
      seconds: { min: 20, max: 20 },
      loadKg: 10,
      loadMode: 'total',
    });
    const result = suggest(
      weighted,
      plan,
      [session(plan, [4, 4, 4])],
      environmentFor(weighted, { loadStepKg: 1 }),
    );
    expect(result).toMatchObject({
      action: 'increase',
      variable: 'load',
      suggestedValue: 11,
      goal: null,
    });
  });

  it('PRO-33: só tempo em isometria acima de 60 s: variação', () => {
    const family = 'f0000000-0000-4000-8000-000000000001';
    const easy = buildExercise({
      tracksReps: false,
      tracksTime: true,
      movementPattern: 'core',
      familyId: family,
      familyLevel: 1,
    });
    const hard = buildExercise({
      tracksReps: false,
      tracksTime: true,
      movementPattern: 'core',
      familyId: family,
      familyLevel: 2,
    });
    const catalog = { ...domainCatalog, exercises: [easy, hard] };
    const run = (min: number, max: number) => {
      const plan = buildPrescription({ reps: null, seconds: { min, max } });
      return suggestProgression(
        plan,
        history(session(plan, [max, max, max])),
        progressionOptions(easy, environmentFor(easy), {}, catalog),
      );
    };
    expect(run(45, 55)).toMatchObject({ action: 'increase', variable: 'time', suggestedValue: 60 });
    expect(run(50, 60)).toMatchObject({ action: 'harder_variation', suggestedExerciseId: hard.id });
  });
});

describe('carga (seção 7 e continuação, 5)', () => {
  it('PRO-19: 25 kg, passo 2,5, 12, 12, 12: aumenta (exatamente 10% é permitido)', () => {
    const plan = benchPlan({ loadKg: 25 });
    expect(onBench([session(plan, [12, 12, 12])], plan)).toMatchObject({
      action: 'increase',
      suggestedValue: 27.5,
    });
  });

  it('PRO-20: 10 kg, passo 2,5, 12, 12, 12: mantém (o passo passa de 10%)', () => {
    const plan = benchPlan({ loadKg: 10 });
    expect(onBench([session(plan, [12, 12, 12])], plan)).toMatchObject({
      action: 'maintain',
      reasonCode: 'needs_extra_for_big_jump',
      goal: { variable: 'reps', value: 14 },
    });
  });

  it('PRO-21: 10 kg, passo 2,5, 14, 14, 14: aumenta para 12,5 kg', () => {
    const plan = benchPlan({ loadKg: 10 });
    expect(onBench([session(plan, [14, 14, 14])], plan)).toMatchObject({
      action: 'increase',
      suggestedValue: 12.5,
    });
  });

  const assistedPullUp = exerciseBySlug('assisted-pull-up-machine');
  const assistedPlan = (kg: number) => buildPrescription({ loadKg: kg, loadMode: 'assisted' });

  it('PRO-22: assistência de 30 kg, passo 2,5, 12, 12, 12: reduz a assistência para 27,5 kg', () => {
    const env = environmentFor(assistedPullUp, { loadStepKg: 2.5 });
    expect(
      suggest(assistedPullUp, assistedPlan(30), [session(assistedPlan(30), [12, 12, 12])], env),
    ).toMatchObject({
      action: 'increase',
      variable: 'load',
      currentValue: 30,
      suggestedValue: 27.5,
    });
  });

  it('PRO-39: a assistência nunca fica abaixo de zero', () => {
    // De 2 kg para 0 é um salto acima de 10%: exige antes 2 repetições acima do máximo.
    const env = environmentFor(assistedPullUp, { loadStepKg: 2.5 });
    expect(
      suggest(assistedPullUp, assistedPlan(2), [session(assistedPlan(2), [14, 14, 14])], env),
    ).toMatchObject({
      suggestedValue: 0,
    });
    const atZero = suggest(
      assistedPullUp,
      assistedPlan(0),
      [session(assistedPlan(0), [12, 12, 12])],
      env,
    );
    expect(atZero).toMatchObject({ action: 'increase', variable: 'reps' });
  });

  it('PRO-22: na assistida, reduzir é dar mais ajuda', () => {
    const env = environmentFor(assistedPullUp, { loadStepKg: 2.5 });
    const s = session(assistedPlan(30), [6, 6, 7], { effort: 'hard' });
    expect(suggest(assistedPullUp, assistedPlan(30), [s], env)).toMatchObject({
      action: 'decrease',
      suggestedValue: 32.5,
    });
  });

  it('PRO-23: pesos 10, 12, 16 e 20; atual 12 kg; 14, 14, 14: próximo é 16 kg', () => {
    const goblet = exerciseBySlug('goblet-squat');
    const plan = buildPrescription({ loadKg: 12, loadMode: 'total' });
    const env = environmentFor(goblet, { availableLoadsKg: [10, 12, 16, 20] });
    expect(suggest(goblet, plan, [session(plan, [14, 14, 14])], env)).toMatchObject({
      action: 'increase',
      suggestedValue: 16,
    });
  });

  it('PRO-24: já na carga máxima, 12, 12, 12: aumenta repetições sem passar do máximo (decisão 18)', () => {
    const result = onBench([session(benchPlan(), [12, 12, 12])], benchPlan(), { maxLoadKg: 40 });
    expect(result).toMatchObject({
      action: 'increase',
      variable: 'reps',
      currentValue: 12,
      suggestedValue: 14,
    });
    const top = benchPlan({ reps: { min: 15, max: 20 } });
    // Supino não tem família: sem variação, execução mais lenta (PRO-28).
    expect(onBench([session(top, [20, 20, 20])], top, { maxLoadKg: 40 })).toMatchObject({
      action: 'maintain',
      reasonCode: 'slower_tempo',
    });
  });

  it('PRO-34: redução de 5% a 10% no passo; sem passo cabível, reduz a meta (decisão 19)', () => {
    const fifty = benchPlan({ loadKg: 50 });
    expect(onBench([session(fifty, [6, 6, 6], { effort: 'hard' })], fifty)).toMatchObject({
      suggestedValue: 47.5,
    });
    const ten = benchPlan({ loadKg: 10 });
    const result = onBench([session(ten, [6, 6, 6], { effort: 'hard' })], ten);
    expect(result).toMatchObject({
      action: 'decrease',
      variable: 'reps',
      currentValue: 12,
      suggestedValue: 10,
    });
    const applied = applySuggestion(
      { exerciseId: bench.id, prescription: ten },
      result!,
      domainCatalog,
      {
        goal: 'hypertrophy',
        level: 'intermediate',
        age: 30,
      },
    );
    expect(applied.prescription).toMatchObject({ loadKg: 10, reps: { min: 6, max: 10 } });
  });

  it('PRO-35: sem carga definida, usa a menor carga das séries concluídas', () => {
    const plan = benchPlan({ loadKg: null });
    const s = session(plan, [
      { reps: 12, kg: 32.5 },
      { reps: 12, kg: 30 },
      { reps: 12, kg: 32.5 },
    ]);
    expect(onBench([s], plan)).toMatchObject({
      action: 'increase',
      currentValue: 30,
      suggestedValue: 32.5,
    });
  });

  it('PRO-27: máquina usada em outro ambiente não é comparada', () => {
    const press = exerciseBySlug('machine-chest-press');
    const plan = benchPlan();
    const env = environmentFor(press, { loadStepKg: 2.5 });
    const here = () => session(plan, [7, 7, 8]);
    const elsewhere = session(plan, [7, 7, 8], { environmentId: 'env-b' });
    expect(suggest(press, plan, [here(), elsewhere], env)).toMatchObject({ action: 'maintain' });
    expect(suggest(press, plan, [here(), here()], env)).toMatchObject({ action: 'decrease' });
    expect(suggest(press, plan, [elsewhere], env)).toMatchObject({
      action: 'maintain',
      reasonCode: 'no_comparable_session',
    });
  });

  it('PRO-40: pesos livres podem ser comparados entre ambientes', () => {
    const easyHere = session(benchPlan(), [8, 8, 8], { effort: 'easy' });
    const easyThere = session(benchPlan(), [8, 8, 8], { effort: 'easy', environmentId: 'env-b' });
    expect(onBench([easyHere, easyThere])).toMatchObject({
      action: 'increase',
      suggestedValue: 42.5,
    });
  });
});

describe('sessões que contam', () => {
  it('PRO-25: séries de aquecimento não influenciam', () => {
    const warm = { reps: 5, kg: 20, warmup: true };
    const s = session(benchPlan(), [warm, 12, 12, 12]);
    expect(onBench([s])).toMatchObject({ action: 'increase' });
    const onlyTwo = session(benchPlan(), [{ reps: 12, kg: 20, warmup: true }, 12, 12, null]);
    expect(onBench([onlyTwo])!.action).not.toBe('increase');
  });

  it('PRO-26: sessões com controles ou cargas diferentes não contam como seguidas', () => {
    const easy = (plan: Prescription) => session(plan, [8, 8, 8], { effort: 'easy' });
    expect(onBench([easy(benchPlan()), easy(benchPlan({ loadKg: 37.5 }))])).toMatchObject({
      action: 'maintain',
    });
    const withTime = benchPlan({ seconds: { min: 2, max: 3 } });
    expect(onBench([easy(benchPlan()), easy(withTime)])).toMatchObject({ action: 'maintain' });
    // A diferente no meio quebra a sequência.
    expect(
      onBench([easy(benchPlan()), easy(benchPlan({ loadKg: 37.5 })), easy(benchPlan())]),
    ).toMatchObject({
      action: 'maintain',
    });
  });

  it('PRO-42: controles desligados e esforço ausente são ignorados', () => {
    const stray = { reps: 12, s: 99, kg: 40 };
    expect(onBench([session(benchPlan(), [stray, stray, stray], { effort: null })])).toMatchObject({
      action: 'increase',
    });
    const noEffort = () => session(benchPlan(), [8, 8, 8], { effort: null });
    expect(onBench([noEffort(), noEffort()])).toMatchObject({ action: 'maintain' });
  });

  it('PRO-43: exercício avulso da sessão não recebe sugestão (decisão 11)', () => {
    expect(
      suggestProgression(
        benchPlan(),
        history(session(benchPlan(), [12, 12, 12])),
        progressionOptions(bench, benchEnv(), { workoutExerciseId: null }),
      ),
    ).toBeNull();
  });

  it('PRO-48: sessão abandonada ou em andamento não conta', () => {
    const abandoned = session(benchPlan(), [12, 12, 12], { status: 'abandoned' });
    expect(onBench([abandoned])).toMatchObject({
      action: 'maintain',
      reasonCode: 'insufficient_data',
    });
  });
});

describe('variações (continuação, 5)', () => {
  const reps = (min: number, max: number) => buildPrescription({ reps: { min, max } });

  it('PRO-28: variação seguinte indisponível: pula para outra compatível da família', () => {
    // Parede (1) → inclinada (2) precisa de apoio; sem ele, com joelhos (3).
    const wall = exerciseBySlug('wall-push-up');
    const plan = reps(15, 20);
    expect(suggest(wall, plan, [session(plan, [20, 20, 20])])).toMatchObject({
      action: 'harder_variation',
      suggestedExerciseId: exerciseBySlug('knee-push-up').id,
    });
  });

  it('PRO-28: sem variação compatível, execução mais lenta', () => {
    const pushUp = exerciseBySlug('push-up');
    const plan = reps(15, 20);
    const result = suggest(pushUp, plan, [session(plan, [20, 20, 20])]);
    expect(result).toMatchObject({
      action: 'maintain',
      reasonCode: 'slower_tempo',
      suggestedExerciseId: null,
    });
    expect(result!.message).toMatch(/devagar/);
  });

  it('PRO-28: variação bloqueada ou contraindicada também é pulada', () => {
    const wall = exerciseBySlug('wall-push-up');
    const plan = reps(15, 20);
    const blocked = suggest(wall, plan, [session(plan, [20, 20, 20])], undefined, {
      blockedExerciseIds: [exerciseBySlug('knee-push-up').id],
    });
    expect(blocked).toMatchObject({ suggestedExerciseId: exerciseBySlug('push-up').id });
  });

  it('PRO-36: difícil demais sem carga para reduzir: nível anterior da família', () => {
    const pushUp = exerciseBySlug('push-up');
    const plan = reps(8, 12);
    expect(suggest(pushUp, plan, [session(plan, [5, 5, 6], { effort: 'hard' })])).toMatchObject({
      action: 'easier_variation',
      suggestedExerciseId: exerciseBySlug('knee-push-up').id,
    });
    // No primeiro nível, sem anterior: a meta desce.
    const wall = exerciseBySlug('wall-push-up');
    expect(suggest(wall, plan, [session(plan, [5, 5, 6], { effort: 'hard' })])).toMatchObject({
      action: 'decrease',
      variable: 'reps',
      suggestedValue: 10,
    });
  });
});
