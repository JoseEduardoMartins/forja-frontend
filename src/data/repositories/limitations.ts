import { and, asc, eq, isNull } from 'drizzle-orm';
import { z } from 'zod';

import { BODY_AREAS } from '@/domain/profile/preferences';

import { write, type LocalContext } from '../local/context';
import { userLimitations } from '../local/schema';
import { deleteRow, upsertRow } from '../sync/outbox';

export type UserLimitation = typeof userLimitations.$inferSelect;
export type BodyArea = (typeof BODY_AREAS)[number];

/** Igual ao Postgres: área da lista e nota de até 500 caracteres. Uma linha por área. */
const limitationsInput = z
  .array(
    z.object({
      bodyArea: z.enum(BODY_AREAS),
      notes: z.string().trim().max(500).nullable().optional(),
    }),
  )
  .refine((items) => new Set(items.map((i) => i.bodyArea)).size === items.length, {
    message: 'cada área aparece uma vez só',
  });

/** Limitações declaradas no questionário (decisão 45). "Nenhuma" é a lista vazia. */
export function createLimitationsRepository(ctx: LocalContext) {
  const active = and(eq(userLimitations.userId, ctx.userId), isNull(userLimitations.deletedAt));

  return {
    list: (): UserLimitation[] =>
      ctx.db
        .select()
        .from(userLimitations)
        .where(active)
        .orderBy(asc(userLimitations.bodyArea))
        .all(),

    /** As áreas ativas, para o gerador. */
    areas: (): BodyArea[] =>
      ctx.db
        .select({ bodyArea: userLimitations.bodyArea })
        .from(userLimitations)
        .where(active)
        .all()
        .map((r) => r.bodyArea as BodyArea),

    /**
     * Troca a lista pela informada: área nova entra, área tirada é excluída, área mantida só muda
     * se a nota mudar. Nada vai para a fila quando nada muda.
     */
    replace(items: { bodyArea: BodyArea; notes?: string | null }[]): UserLimitation[] {
      const wanted = new Map(
        limitationsInput.parse(items).map((i) => [i.bodyArea, i.notes?.trim() || null]),
      );
      return write(ctx, (tx) => {
        const current = tx.select().from(userLimitations).where(active).all();
        const now = ctx.now();
        for (const row of current) {
          if (!wanted.has(row.bodyArea as BodyArea)) {
            deleteRow(tx, ctx, 'user_limitations', row);
          } else if (wanted.get(row.bodyArea as BodyArea) !== row.notes) {
            const updated = {
              ...row,
              notes: wanted.get(row.bodyArea as BodyArea)!,
              updatedAt: now,
            };
            upsertRow(tx, ctx, 'user_limitations', updated);
          }
        }
        const kept = new Set(current.map((r) => r.bodyArea));
        for (const [bodyArea, notes] of wanted) {
          if (kept.has(bodyArea)) continue;
          upsertRow(tx, ctx, 'user_limitations', {
            id: ctx.newId(),
            userId: ctx.userId,
            bodyArea,
            notes,
            createdAt: now,
            updatedAt: now,
            deletedAt: null,
          });
        }
        return tx
          .select()
          .from(userLimitations)
          .where(active)
          .orderBy(asc(userLimitations.bodyArea))
          .all();
      });
    },
  };
}
