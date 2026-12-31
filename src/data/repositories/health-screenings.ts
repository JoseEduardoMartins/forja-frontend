import { and, desc, eq, isNull } from 'drizzle-orm';
import { z } from 'zod';

import { isConsentCurrent, type Consent } from '@/domain/profile/consent';
import {
  needsClearanceFor,
  screeningAnswersSchema,
  type ScreeningAnswers,
  type ScreeningStatus,
} from '@/domain/profile/screening';

import { write, type LocalContext } from '../local/context';
import { healthScreenings } from '../local/schema';
import { upsertRow } from '../sync/outbox';

export type HealthScreening = typeof healthScreenings.$inferSelect;

const consentInput = z.object({
  version: z.string().refine(isConsentCurrent, 'aceite de uma versão que não é a atual'),
  acceptedAt: z.iso.datetime({ offset: true }),
});

/**
 * Triagens de saúde. Cada triagem respondida é um registro novo; a mais recente é a que vale e as
 * anteriores ficam no histórico (decisão 70). Nada é gravado sem o aceite da versão atual do
 * consentimento (USR-03, USR-10).
 */
export function createHealthScreeningsRepository(ctx: LocalContext) {
  const active = and(eq(healthScreenings.userId, ctx.userId), isNull(healthScreenings.deletedAt));
  const newestFirst = [desc(healthScreenings.createdAt), desc(healthScreenings.id)] as const;
  const findLatest = (db: Pick<LocalContext['db'], 'select'>) =>
    db
      .select()
      .from(healthScreenings)
      .where(active)
      .orderBy(...newestFirst)
      .limit(1)
      .get() ?? null;

  return {
    latest: (): HealthScreening | null => findLatest(ctx.db),

    list: (): HealthScreening[] =>
      ctx.db
        .select()
        .from(healthScreenings)
        .where(active)
        .orderBy(...newestFirst)
        .all(),

    /** O que o gerador precisa saber; `null` sem triagem. */
    status(): ScreeningStatus | null {
      const latest = findLatest(ctx.db);
      return (
        latest && {
          needsClearance: latest.needsClearance,
          clearanceConfirmedAt: latest.clearanceConfirmedAt,
          consentVersion: latest.consentVersion,
        }
      );
    },

    /** Grava a triagem respondida com o aceite do consentimento. Qualquer "sim" pede liberação. */
    record(input: { answers: ScreeningAnswers; consent: Consent }): HealthScreening {
      const answers = screeningAnswersSchema.parse(input.answers);
      const consent = consentInput.parse(input.consent);
      return write(ctx, (tx) => {
        const now = ctx.now();
        const row: HealthScreening = {
          id: ctx.newId(),
          userId: ctx.userId,
          answers,
          needsClearance: needsClearanceFor(answers),
          clearanceConfirmedAt: null,
          consentVersion: consent.version,
          consentedAt: consent.acceptedAt,
          createdAt: now,
          updatedAt: now,
          deletedAt: null,
        };
        upsertRow(tx, ctx, 'health_screenings', row);
        return row;
      });
    },

    /**
     * "Já tenho liberação": grava a data na triagem mais recente. Quem chama já pediu a confirmação
     * explícita (decisão 70). Sem triagem que peça liberação, não há o que confirmar.
     */
    confirmClearance(): HealthScreening {
      return write(ctx, (tx) => {
        const latest = findLatest(tx);
        if (!latest?.needsClearance) throw new Error('a triagem mais recente não pede liberação');
        if (latest.clearanceConfirmedAt) return latest;
        const now = ctx.now();
        const row: HealthScreening = { ...latest, clearanceConfirmedAt: now, updatedAt: now };
        upsertRow(tx, ctx, 'health_screenings', row);
        return row;
      });
    },
  };
}
