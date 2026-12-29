import { and, desc, eq, isNull } from 'drizzle-orm';
import { z } from 'zod';

import { write, type LocalContext } from '../local/context';
import { bodyMeasurements } from '../local/schema';
import { deleteRow, upsertRow } from '../sync/outbox';

export type BodyMeasurement = typeof bodyMeasurements.$inferSelect;

/** Igual ao Postgres: peso acima de 0 e abaixo de 500 kg, data com fuso. */
const measurementInput = z.object({
  weightKg: z.number().gt(0).lt(500),
  measuredAt: z.iso.datetime({ offset: true }),
});

/** Medidas de peso. O peso atual é o da medida mais recente, não o da última digitada (USR-04). */
export function createBodyMeasurementsRepository(ctx: LocalContext) {
  const active = and(eq(bodyMeasurements.userId, ctx.userId), isNull(bodyMeasurements.deletedAt));
  // Mais recente primeiro; empates pela data em que foi registrada e, por fim, pelo id.
  const newestFirst = [
    desc(bodyMeasurements.measuredAt),
    desc(bodyMeasurements.createdAt),
    desc(bodyMeasurements.id),
  ] as const;

  return {
    list: (): BodyMeasurement[] =>
      ctx.db
        .select()
        .from(bodyMeasurements)
        .where(active)
        .orderBy(...newestFirst)
        .all(),

    current: (): BodyMeasurement | null =>
      ctx.db
        .select()
        .from(bodyMeasurements)
        .where(active)
        .orderBy(...newestFirst)
        .limit(1)
        .get() ?? null,

    add(input: { weightKg: number; measuredAt: string }): BodyMeasurement {
      const fields = measurementInput.parse(input);
      return write(ctx, (tx) => {
        const now = ctx.now();
        const row: BodyMeasurement = {
          id: ctx.newId(),
          userId: ctx.userId,
          weightKg: fields.weightKg,
          measuredAt: fields.measuredAt,
          createdAt: now,
          updatedAt: now,
          deletedAt: null,
        };
        upsertRow(tx, ctx, 'body_measurements', row);
        return row;
      });
    },

    remove(id: string): void {
      write(ctx, (tx) => {
        const row = tx
          .select()
          .from(bodyMeasurements)
          .where(and(active, eq(bodyMeasurements.id, id)))
          .get();
        if (row) deleteRow(tx, ctx, 'body_measurements', row);
      });
    },
  };
}
