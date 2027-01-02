import type { LocalContext } from '../../src/data/local/context';
import { createEnvironmentsRepository } from '../../src/data/repositories/environments';
import { createPlansRepository } from '../../src/data/repositories/plans';
import {
  createPreferencesRepository,
  createProfileRepository,
} from '../../src/data/repositories/profile';
import { createSessionEnd } from '../../src/data/repositories/session-end';
import { createSessionsRepository } from '../../src/data/repositories/sessions';
import {
  createSuggestionsRepository,
  SuggestionError,
  type StoredSuggestion,
} from '../../src/data/repositories/suggestions';
import { pendingItems } from '../../src/data/sync/outbox';
import { prescribe } from '../../src/domain/generator/prescription';
import { buildPrescription, exerciseBySlug } from '../builders/domain';
import { buildLocalContext, equipmentId } from '../builders/local-context';

const BENCH = exerciseBySlug('barbell-bench-press');
const PUSH_UP = exerciseBySlug('push-up');
const FEET_UP = exerciseBySlug('feet-elevated-push-up');
const SQUAT = exerciseBySlug('bodyweight-squat');

/**
 * Ana, 36 anos, intermediária, força, 45 min. Um dia na "Academia" (barra com passo de 2,5 kg e
 * banco) com supino (3 × 8–12, 40 kg) e flexão (3 × 8–12).
 */
function setup(overrides: Partial<LocalContext> = {}) {
  const local = buildLocalContext(overrides);
  const { ctx } = local;
  createProfileRepository(ctx).save({
    name: 'Ana',
    birthDate: '1990-05-20',
    heightCm: 165,
    experienceLevel: 'intermediate',
  });
  createPreferencesRepository(ctx).save({
    goal: 'strength',
    daysPerWeek: 3,
    sessionMinutes: 45,
    trainingStyle: 'weights',
    priorityMuscleIds: [],
  });
  const gym = createEnvironmentsRepository(ctx).create({
    name: 'Academia',
    type: 'gym',
    isDefault: true,
    equipment: [
      { equipmentId: equipmentId('barbell'), quantity: 1 },
      { equipmentId: equipmentId('flat-bench') },
    ],
  });
  const plans = createPlansRepository(ctx);
  const day = plans.createManual({ days: 2, environmentId: gym.id }).workouts[0]!;
  const bench = plans.addExercise(
    day.id,
    BENCH.id,
    buildPrescription({ loadKg: 40, loadMode: 'total' }),
  );
  const pushUp = plans.addExercise(day.id, PUSH_UP.id, buildPrescription());
  return {
    ...local,
    plans,
    sessions: createSessionsRepository(ctx),
    end: createSessionEnd(ctx),
    suggestions: createSuggestionsRepository(ctx),
    gym,
    day,
    bench,
    pushUp,
  };
}
type Setup = ReturnType<typeof setup>;

type Done = { reps: number[]; loadKg?: number; effort?: 'easy' | 'right' | 'hard'; pain?: boolean };

/** Faz uma sessão do dia: as séries de cada exercício, na ordem do treino, e conclui. */
function train(
  s: Setup,
  done: { bench?: Done; pushUp?: Done },
  finish: 'finish' | 'abandon' = 'finish',
) {
  const session = s.sessions.start({ workoutId: s.day.id });
  const [benchEntry, pushUpEntry] = session.exercises;
  const record = (entryId: string, d: Done | undefined) => {
    if (!d) return;
    d.reps.forEach((reps, i) =>
      s.sessions.recordSet(entryId, i + 1, { reps, durationS: null, loadKg: d.loadKg ?? null }),
    );
    if (d.effort || d.pain) s.sessions.setEffort(entryId, d.effort ?? null, d.pain ?? false);
  };
  record(benchEntry!.id, done.bench);
  record(pushUpEntry!.id, done.pushUp);
  if (finish === 'abandon') s.sessions.abandon(session.id);
  else s.end.finish(session.id);
  return { session, benchEntry: benchEntry!, pushUpEntry: pushUpEntry! };
}

const planRow = (s: Setup, id: string) =>
  s.plans
    .active()!
    .workouts.flatMap((w) => w.exercises)
    .find((e) => e.id === id)!;

const byExercise = (list: StoredSuggestion[], workoutExerciseId: string) =>
  list.filter((x) => x.workoutExerciseId === workoutExerciseId);

const ALL_AT_MAX = { reps: [12, 12, 12], loadKg: 40, effort: 'right' as const };
const WITHIN = { reps: [10, 10, 10] };

describe('sugestões ao concluir (decisão 128)', () => {
  it('PRO-41: concluir cria a sugestão com o motivo em texto, pendente e na fila de envio', () => {
    const s = setup();
    const { session } = train(s, { bench: ALL_AT_MAX, pushUp: WITHIN });

    const [bench] = byExercise(s.suggestions.forSession(session.id), s.bench.id);
    expect(bench).toMatchObject({
      action: 'increase',
      variable: 'load',
      currentValue: 40,
      suggestedValue: 42.5,
      status: 'pending',
      exerciseName: 'Supino reto com barra',
      message:
        'Você completou 12 repetições em todas as séries. Tente 42,5 kg no próximo treino, começando com 8 repetições.',
    });
    const queued = pendingItems(s.db, 1000).filter(
      (i) => i.tableName === 'progression_suggestions',
    );
    expect(queued.map((i) => i.rowId)).toEqual(
      expect.arrayContaining([JSON.stringify([bench!.id])]),
    );
  });

  it('PRO-29: a sugestão nova não muda o treino', () => {
    const s = setup();
    train(s, { bench: ALL_AT_MAX, pushUp: WITHIN });
    expect(planRow(s, s.bench.id).targetLoadKg).toBe(40);
  });

  it('PRO-49: "manter" fica gravado para o resumo, mas não aparece em Hoje (decisão 130)', () => {
    const s = setup();
    const { session } = train(s, { bench: ALL_AT_MAX, pushUp: WITHIN });
    expect(byExercise(s.suggestions.forSession(session.id), s.pushUp.id)).toEqual([
      expect.objectContaining({ action: 'maintain', status: 'pending' }),
    ]);
    expect(s.suggestions.pending().map((x) => x.workoutExerciseId)).toEqual([s.bench.id]);
  });

  it('PRO-47: exercício pulado não recebe sugestão (decisão 128)', () => {
    const s = setup();
    const session = s.sessions.start({ workoutId: s.day.id });
    const [benchEntry, pushUpEntry] = session.exercises;
    ALL_AT_MAX.reps.forEach((reps, i) =>
      s.sessions.recordSet(pushUpEntry!.id, i + 1, { reps, durationS: null, loadKg: null }),
    );
    s.sessions.skipExercise(benchEntry!.id, true);
    s.end.finish(session.id);
    expect(s.suggestions.forSession(session.id).map((x) => x.workoutExerciseId)).toEqual([
      s.pushUp.id,
    ]);
  });

  it('PRO-47: exercício avulso, acrescentado só na sessão, não recebe sugestão (decisão 128)', () => {
    const s = setup();
    const session = s.sessions.start({ workoutId: s.day.id });
    const added = s.sessions.addExercise(session.id, {
      exerciseId: SQUAT.id,
      prescription: {
        sets: 3,
        restSeconds: 60,
        tracksReps: true,
        tracksTime: false,
        tracksLoad: false,
        loadMode: null,
        repsMin: 8,
        repsMax: 12,
        durationMinS: null,
        durationMaxS: null,
        targetLoadKg: null,
      },
      isUnilateral: false,
    });
    [12, 12, 12].forEach((reps, i) =>
      s.sessions.recordSet(added.id, i + 1, { reps, durationS: null, loadKg: null }),
    );
    s.end.finish(session.id);
    expect(s.suggestions.forSession(session.id).map((x) => x.sessionExerciseId)).not.toContain(
      added.id,
    );
  });

  it('PRO-47: treino de um plano que deixou de ser o ativo não recebe sugestão (decisão 128)', () => {
    const s = setup();
    const session = s.sessions.start({ workoutId: s.day.id });
    ALL_AT_MAX.reps.forEach((reps, i) =>
      s.sessions.recordSet(session.exercises[0]!.id, i + 1, {
        reps,
        durationS: null,
        loadKg: 40,
      }),
    );
    s.plans.createManual({ days: 2, environmentId: s.gym.id });
    s.end.finish(session.id);
    expect(s.suggestions.forSession(session.id)).toEqual([]);
  });

  it('PRO-47: exercício trocado só na sessão não recebe sugestão do exercício do treino (decisão 128)', () => {
    const s = setup();
    const session = s.sessions.start({ workoutId: s.day.id });
    const pushUpEntry = session.exercises[1]!;
    s.sessions.swapExercise(pushUpEntry.id, {
      exerciseId: SQUAT.id,
      prescription: {
        sets: 3,
        restSeconds: 60,
        tracksReps: true,
        tracksTime: false,
        tracksLoad: false,
        loadMode: null,
        repsMin: 8,
        repsMax: 12,
        durationMinS: null,
        durationMaxS: null,
        targetLoadKg: null,
      },
      isUnilateral: false,
    });
    s.end.finish(session.id);
    expect(byExercise(s.suggestions.forSession(session.id), s.pushUp.id)).toEqual([]);
  });

  it('PRO-47: compara com o treino como ficou depois de "Atualizar o treino" (decisão 128)', () => {
    const s = setup();
    const session = s.sessions.start({ workoutId: s.day.id });
    const benchEntry = session.exercises[0]!;
    // Na sessão, a carga passou para 45 kg, e "Atualizar o treino" leva isso ao plano.
    s.sessions.updatePrescription(benchEntry.id, {
      sets: 3,
      restSeconds: 90,
      tracksReps: true,
      tracksTime: false,
      tracksLoad: true,
      loadMode: 'total',
      repsMin: 8,
      repsMax: 12,
      durationMinS: null,
      durationMaxS: null,
      targetLoadKg: 45,
    });
    [12, 12, 12].forEach((reps, i) =>
      s.sessions.recordSet(benchEntry.id, i + 1, { reps, durationS: null, loadKg: 45 }),
    );
    s.end.finish(session.id, [benchEntry.id]);
    expect(byExercise(s.suggestions.forSession(session.id), s.bench.id)).toEqual([
      expect.objectContaining({ action: 'increase', currentValue: 45, suggestedValue: 47.5 }),
    ]);
  });

  it('PRO-48: sessão descartada não gera sugestão (decisão 129)', () => {
    const s = setup();
    const { session } = train(s, { bench: ALL_AT_MAX }, 'abandon');
    expect(s.suggestions.forSession(session.id)).toEqual([]);
  });

  it('PRO-48: sessão descartada não entra na comparação das sessões seguidas (decisão 129)', () => {
    const s = setup();
    const easy = { reps: [10, 10, 10], loadKg: 40, effort: 'easy' as const };
    train(s, { bench: easy });
    // Descartada com "Pesado" e abaixo do mínimo: se contasse, a regra seria reduzir.
    train(s, { bench: { reps: [5, 5, 5], loadKg: 40, effort: 'hard' } }, 'abandon');
    const { session } = train(s, { bench: easy });
    expect(byExercise(s.suggestions.forSession(session.id), s.bench.id)).toEqual([
      expect.objectContaining({ action: 'increase', reasonCode: 'easy_twice' }),
    ]);
  });

  it('PRO-50: a nova sugestão do mesmo exercício do treino ignora a anterior pendente (decisão 131)', () => {
    const s = setup();
    const first = train(s, { bench: ALL_AT_MAX });
    const second = train(s, { bench: ALL_AT_MAX });
    const [old] = byExercise(s.suggestions.forSession(first.session.id), s.bench.id);
    const [fresh] = byExercise(s.suggestions.forSession(second.session.id), s.bench.id);
    expect(old!.status).toBe('dismissed');
    expect(fresh!.status).toBe('pending');
    expect(byExercise(s.suggestions.pending(), s.bench.id).map((x) => x.id)).toEqual([fresh!.id]);
  });
});

describe('aceitar, ajustar e ignorar', () => {
  const benchSuggestion = (s: Setup) => byExercise(s.suggestions.pending(), s.bench.id)[0]!;

  it('PRO-51: aceitar grava o treino e a situação juntos (decisão 132)', () => {
    const s = setup();
    train(s, { bench: ALL_AT_MAX });
    const suggestion = benchSuggestion(s);
    const before = pendingItems(s.db, 1000).length;
    expect(s.suggestions.accept(suggestion.id)).toBe('accepted');
    expect(planRow(s, s.bench.id).targetLoadKg).toBe(42.5);
    expect(s.suggestions.forSession(suggestion.sessionId)[0]!.status).toBe('accepted');
    const queued = pendingItems(s.db, 1000).slice(before);
    expect(queued.map((i) => i.tableName).sort()).toEqual([
      'progression_suggestions',
      'workout_exercises',
    ]);
  });

  it('PRO-30: aceitar duas vezes aplica uma vez só', () => {
    const s = setup();
    train(s, { bench: ALL_AT_MAX });
    const suggestion = benchSuggestion(s);
    s.suggestions.accept(suggestion.id);
    const before = pendingItems(s.db, 1000).length;
    expect(s.suggestions.accept(suggestion.id)).toBe('already_applied');
    expect(planRow(s, s.bench.id).targetLoadKg).toBe(42.5);
    expect(pendingItems(s.db, 1000)).toHaveLength(before);
  });

  it('PRO-30: treino que já está como a sugestão pede (aceita em outro aparelho) não muda', () => {
    const s = setup();
    train(s, { bench: ALL_AT_MAX });
    const suggestion = benchSuggestion(s);
    s.plans.updateExercise(s.bench.id, {
      prescription: buildPrescription({ loadKg: 42.5, loadMode: 'total' }),
    });
    const updatedAt = planRow(s, s.bench.id).updatedAt;
    expect(s.suggestions.accept(suggestion.id)).toBe('already_applied');
    expect(planRow(s, s.bench.id)).toMatchObject({ targetLoadKg: 42.5, updatedAt });
    expect(s.suggestions.forSession(suggestion.sessionId)[0]!.status).toBe('accepted');
  });

  it('PRO-29: ignorar não muda o treino, e a sugestão ignorada não pode ser aceita', () => {
    const s = setup();
    train(s, { bench: ALL_AT_MAX });
    const suggestion = benchSuggestion(s);
    s.suggestions.dismiss(suggestion.id);
    expect(planRow(s, s.bench.id).targetLoadKg).toBe(40);
    expect(s.suggestions.pending()).toEqual([]);
    expect(() => s.suggestions.accept(suggestion.id)).toThrow(
      expect.objectContaining({ code: 'not_pending' }),
    );
    expect(planRow(s, s.bench.id).targetLoadKg).toBe(40);
  });

  it('PRO-52: com a carga do treino mudada, recusa com o aviso e marca como ignorada (decisão 133)', () => {
    const s = setup();
    train(s, { bench: ALL_AT_MAX });
    const suggestion = benchSuggestion(s);
    s.plans.updateExercise(s.bench.id, {
      prescription: buildPrescription({ loadKg: 45, loadMode: 'total' }),
    });
    expect(() => s.suggestions.accept(suggestion.id)).toThrow(
      new SuggestionError('stale', 'O treino mudou desde esta sugestão'),
    );
    expect(planRow(s, s.bench.id).targetLoadKg).toBe(45);
    expect(s.suggestions.forSession(suggestion.sessionId)[0]!.status).toBe('dismissed');
  });

  it('PRO-52: com o exercício trocado no treino, recusa e marca como ignorada (decisão 133)', () => {
    const s = setup();
    train(s, { bench: ALL_AT_MAX });
    const suggestion = benchSuggestion(s);
    s.plans.replaceExercise(s.bench.id, PUSH_UP.id, buildPrescription());
    expect(() => s.suggestions.accept(suggestion.id)).toThrow(
      expect.objectContaining({ code: 'stale', message: 'O treino mudou desde esta sugestão' }),
    );
    expect(planRow(s, s.bench.id).exerciseId).toBe(PUSH_UP.id);
    expect(s.suggestions.forSession(suggestion.sessionId)[0]!.status).toBe('dismissed');
  });

  it('PRO-45: "Ajustar valor" aplica o valor escolhido e o guarda na sugestão', () => {
    const s = setup();
    train(s, { bench: ALL_AT_MAX });
    const suggestion = benchSuggestion(s);
    expect(s.suggestions.adjustOptions(suggestion.id)).toEqual({
      variable: 'load',
      kind: 'range',
      min: 0,
      max: 1000,
      stepKg: 2.5,
    });
    expect(s.suggestions.accept(suggestion.id, 45)).toBe('accepted');
    expect(planRow(s, s.bench.id).targetLoadKg).toBe(45);
    expect(s.suggestions.forSession(suggestion.sessionId)[0]).toMatchObject({
      status: 'accepted',
      suggestedValue: 45,
    });
  });

  it('PRO-53: valor fora do passo do ambiente é recusado e nada muda (decisão 134)', () => {
    const s = setup();
    train(s, { bench: ALL_AT_MAX });
    const suggestion = benchSuggestion(s);
    expect(() => s.suggestions.accept(suggestion.id, 41)).toThrow(
      new SuggestionError('invalid', 'Use múltiplos de 2,5 kg.'),
    );
    expect(planRow(s, s.bench.id).targetLoadKg).toBe(40);
    expect(benchSuggestion(s)).toMatchObject({ status: 'pending', suggestedValue: 42.5 });
  });

  it('PRO-44: aceitar a variação troca o exercício pela faixa inicial da nova e mantém o histórico', () => {
    const s = setup();
    s.plans.updateExercise(s.pushUp.id, {
      prescription: buildPrescription({ reps: { min: 18, max: 20 } }),
    });
    const { session, pushUpEntry } = train(s, { pushUp: { reps: [20, 20, 20] } });
    const [variation] = byExercise(s.suggestions.pending(), s.pushUp.id);
    expect(variation).toMatchObject({
      action: 'harder_variation',
      suggestedExerciseId: FEET_UP.id,
    });

    s.suggestions.accept(variation!.id);
    const initial = prescribe(FEET_UP, {
      goal: 'strength',
      level: 'intermediate',
      age: 36,
      role: 'main',
    });
    expect(planRow(s, s.pushUp.id)).toMatchObject({
      exerciseId: FEET_UP.id,
      sets: 3,
      repsMin: initial.reps!.min,
      repsMax: initial.reps!.max,
    });
    const history = s.sessions.get(session.id)!.exercises.find((e) => e.id === pushUpEntry.id)!;
    expect(history).toMatchObject({ exerciseId: PUSH_UP.id, exerciseNameSnapshot: 'Flexão' });
    expect(history.sets).toHaveLength(3);
  });

  it('PRO-54: a troca por dor não tem Aceitar; "Trocar no treino" troca e marca como aceita (decisão 135)', () => {
    const s = setup();
    train(s, { bench: { ...ALL_AT_MAX, pain: true } });
    const [pain] = byExercise(s.suggestions.pending(), s.bench.id);
    expect(pain).toMatchObject({ action: 'swap', reasonCode: 'pain' });
    expect(pain!.message).toContain('procure um profissional');
    expect(() => s.suggestions.accept(pain!.id)).toThrow(
      expect.objectContaining({ code: 'invalid' }),
    );
    expect(s.suggestions.adjustOptions(pain!.id)).toBeNull();

    s.suggestions.acceptSwap(pain!.id, PUSH_UP.id, buildPrescription());
    expect(planRow(s, s.bench.id).exerciseId).toBe(PUSH_UP.id);
    expect(s.suggestions.pending()).toEqual([]);
  });
});
