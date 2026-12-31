import { and, eq, isNull, or } from 'drizzle-orm';

import { write, type LocalContext } from '../local/context';
import { exercises, userExercisePreferences } from '../local/schema';
import { deleteRow, upsertRow } from '../sync/outbox';

export type ExercisePreference = 'favorite' | 'blocked';

/**
 * Favoritos e bloqueios (seção 8, item 6): uma linha por exercício, com uma das duas marcas.
 * Tirar a marca exclui a linha; marcar de novo reativa a mesma linha (decisão 20).
 */
export function createExercisePreferencesRepository(ctx: LocalContext) {
  const mine = and(
    eq(userExercisePreferences.userId, ctx.userId),
    isNull(userExercisePreferences.deletedAt),
  );
  const ids = (preference: ExercisePreference) =>
    ctx.db
      .select({ id: userExercisePreferences.exerciseId })
      .from(userExercisePreferences)
      .where(and(mine, eq(userExercisePreferences.preference, preference)))
      .all()
      .map((r) => r.id)
      .sort();

  return {
    favoriteIds: () => ids('favorite'),
    blockedIds: () => ids('blocked'),

    /** A marca do exercício, ou `null`. */
    of(exerciseId: string): ExercisePreference | null {
      const row = ctx.db
        .select({ preference: userExercisePreferences.preference })
        .from(userExercisePreferences)
        .where(and(mine, eq(userExercisePreferences.exerciseId, exerciseId)))
        .get();
      return (row?.preference as ExercisePreference | undefined) ?? null;
    },

    /** Marca como favorito ou bloqueado, ou tira a marca com `null`. */
    set(exerciseId: string, preference: ExercisePreference | null): void {
      write(ctx, (tx) => {
        const visible = tx
          .select({ id: exercises.id })
          .from(exercises)
          .where(
            and(
              eq(exercises.id, exerciseId),
              isNull(exercises.deletedAt),
              or(isNull(exercises.ownerId), eq(exercises.ownerId, ctx.userId)),
            ),
          )
          .get();
        if (!visible) throw new Error('exercício não encontrado');
        const key = and(
          eq(userExercisePreferences.userId, ctx.userId),
          eq(userExercisePreferences.exerciseId, exerciseId),
        );
        const existing = tx.select().from(userExercisePreferences).where(key).get();
        const live = existing && existing.deletedAt === null ? existing : null;
        if ((live?.preference ?? null) === preference) return;
        const now = ctx.now();
        if (preference === null) {
          deleteRow(tx, ctx, 'user_exercise_preferences', live!);
          return;
        }
        upsertRow(tx, ctx, 'user_exercise_preferences', {
          userId: ctx.userId,
          exerciseId,
          preference,
          createdAt: existing?.createdAt ?? now,
          updatedAt: now,
          deletedAt: null,
        });
      });
    },
  };
}
