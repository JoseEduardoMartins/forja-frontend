import { availableExercises } from '@/domain/environment/availability';
import {
  describeBlocked,
  describePlanChange,
  planChanges,
  type PlanChange,
} from '@/domain/tracking/plan-changes';
import { prescriptionOf } from '@/domain/tracking/snapshot';

import { writeTogether, type LocalContext } from '../local/context';
import { createCatalogRepository } from './catalog';
import { createEnvironmentsRepository } from './environments';
import { environmentOf } from './generation-input';
import { createPlansRepository, rowPrescription } from './plans';
import { createSessionsRepository, SessionError } from './sessions';
import { createSessionSuggestions } from './suggestions';

/** Uma linha da confirmação de "Atualizar o treino" (decisão 118). */
export type SessionEndItem = { sessionExerciseId: string; text: string };

export type SessionEndPreview = {
  /** O que vai para o treino com "Atualizar o treino". */
  changes: SessionEndItem[];
  /** Trocas e exercícios adicionados que não dá para fazer no ambiente do treino. */
  blocked: SessionEndItem[];
};

/**
 * O fim da sessão (decisões 118 e 120): a lista do que pode ir para o treino e a conclusão, que
 * grava no plano só o que a pessoa confirmou, junto com a sessão concluída, numa transação só.
 */
export function createSessionEnd(ctx: LocalContext) {
  function gather(inner: LocalContext, sessionId: string) {
    const session = createSessionsRepository(inner).get(sessionId);
    if (!session) throw new SessionError('not_found', 'sessão não encontrada');
    const catalog = createCatalogRepository(inner.db).domainCatalog({
      ownerId: inner.userId,
      includeInactive: true,
    });
    const byId = new Map(catalog.exercises.map((e) => [e.id, e]));
    // Só o treino do plano ativo recebe mudanças: o de um plano arquivado não volta a ser usado.
    const workout =
      createPlansRepository(inner)
        .active()
        ?.workouts.find((w) => w.id === session.workoutId) ?? null;
    const environments = createEnvironmentsRepository(inner);
    // Dia sem ambiente usa o padrão (decisão 96); sem nenhum, tudo é possível, como ao adicionar.
    const environment = workout
      ? ((workout.environmentId ? environments.get(workout.environmentId) : null) ??
        environments.getDefault())
      : null;
    const possible = environment
      ? new Set(
          availableExercises(
            createCatalogRepository(inner.db).domainCatalog({ ownerId: inner.userId }),
            environmentOf(inner, environment).environment,
          ).map((e) => e.id),
        )
      : null;
    const result = planChanges(
      session.exercises.map((e) => ({
        id: e.id,
        exerciseId: e.exerciseId,
        workoutExerciseId: e.workoutExerciseId,
        origin: e.prescription.origin,
        skipped: e.skipped,
        prescription: prescriptionOf(e.prescription),
      })),
      workout
        ? workout.exercises.map((row) => ({
            id: row.id,
            exerciseId: row.exerciseId,
            prescription: rowPrescription(row, byId.get(row.exerciseId)?.isUnilateral ?? false),
          }))
        : null,
      (exerciseId) => possible === null || possible.has(exerciseId),
    );
    const snapshotNames = new Map(
      session.exercises.map((e) => [e.exerciseId, e.exerciseNameSnapshot]),
    );
    const nameOf = (id: string) => byId.get(id)?.name ?? snapshotNames.get(id) ?? 'Exercício';
    return { session, workout, environment, result, nameOf };
  }

  return {
    /** O que a sessão pode levar ao treino, para a confirmação ao concluir. */
    preview(sessionId: string): SessionEndPreview {
      const { result, nameOf, environment } = gather(ctx, sessionId);
      return {
        changes: result.changes.map((c) => ({
          sessionExerciseId: c.sessionExerciseId,
          text: describePlanChange(c, nameOf),
        })),
        blocked: result.blocked.map((b) => ({
          sessionExerciseId: b.sessionExerciseId,
          text: describeBlocked(b, nameOf, environment?.name ?? null),
        })),
      };
    },

    /**
     * Conclui a sessão (SIN-09). Com `apply`, grava no treino as mudanças confirmadas que ainda
     * valem, conferidas de novo aqui dentro (EXE-08), e cria as sugestões de progressão (decisão
     * 128). Tudo numa transação: se a sessão já tinha terminado, nada vai para o plano, e concluir
     * de novo não repete nada.
     */
    finish(sessionId: string, apply: readonly string[] = []): void {
      writeTogether(ctx, (inner) => {
        const { workout, result } = gather(inner, sessionId);
        const plans = createPlansRepository(inner);
        const confirmed = new Set(apply);
        const chosen = result.changes.filter((c) => confirmed.has(c.sessionExerciseId));
        for (const change of chosen) applyChange(plans, workout!.id, change);
        const sessions = createSessionsRepository(inner);
        sessions.finish(sessionId);
        // As sugestões comparam com o treino como ficou (decisão 128).
        const updated = workout
          ? (plans.active()?.workouts.find((w) => w.id === workout.id) ?? null)
          : null;
        createSessionSuggestions(inner, sessions.get(sessionId)!, updated);
      });
    },
  };
}

function applyChange(
  plans: ReturnType<typeof createPlansRepository>,
  workoutId: string,
  change: PlanChange,
) {
  switch (change.kind) {
    case 'prescription':
      plans.updateExercise(change.workoutExerciseId, { prescription: change.prescription });
      return;
    case 'swap':
      plans.replaceExercise(change.workoutExerciseId, change.exerciseId, change.prescription);
      return;
    case 'add':
      plans.addExercise(workoutId, change.exerciseId, change.prescription);
  }
}
