import { and, asc, desc, eq, inArray, isNull, ne } from 'drizzle-orm';
import { z } from 'zod';

import { write, type LocalContext, type Tx } from '../local/context';
import { environmentEquipment, equipment, trainingEnvironments } from '../local/schema';
import { deleteRow, upsertRow } from '../sync/outbox';

export type TrainingEnvironment = typeof trainingEnvironments.$inferSelect;
export type EnvironmentEquipment = typeof environmentEquipment.$inferSelect;

/**
 * As mesmas regras do Postgres (`training_environments` e `environment_equipment`), checadas antes
 * de gravar: um item que o servidor recusaria ficaria bloqueado na fila.
 */
export const environmentInput = z.object({
  name: z.string().trim().min(1).max(60),
  type: z.enum(['gym', 'home', 'condo', 'outdoor', 'other']),
  space: z.enum(['small', 'normal']).default('normal'),
  allowsImpact: z.boolean().default(true),
});
export type EnvironmentInput = z.input<typeof environmentInput>;

const load = z.number().positive().max(9999.99);
export const equipmentItemInput = z
  .object({
    equipmentId: z.uuid(),
    quantity: z.number().int().min(1).max(50).default(1),
    availableLoadsKg: z.array(load).min(1).max(100).nullable().default(null),
    loadStepKg: load.nullable().default(null),
    maxLoadKg: load.nullable().default(null),
    /** Quando o usuário confirmou que o objeto improvisado é seguro (AMB-06). */
    safetyConfirmedAt: z.iso.datetime({ offset: true }).nullable().default(null),
  })
  .refine(
    (item) =>
      item.maxLoadKg === null ||
      item.availableLoadsKg === null ||
      item.availableLoadsKg.every((kg) => kg <= item.maxLoadKg!),
    { message: 'há peso disponível acima da carga máxima', path: ['maxLoadKg'] },
  );
export type EquipmentItemInput = z.input<typeof equipmentItemInput>;

export class EnvironmentError extends Error {
  constructor(
    readonly code: 'not_found' | 'unknown_equipment' | 'improvised_needs_confirmation',
    message: string,
  ) {
    super(message);
    this.name = 'EnvironmentError';
  }
}

/** Ambientes de treino e os equipamentos de cada um. */
export function createEnvironmentsRepository(ctx: LocalContext) {
  const mine = and(
    eq(trainingEnvironments.userId, ctx.userId),
    isNull(trainingEnvironments.deletedAt),
  );

  function findEnvironment(db: Pick<LocalContext['db'], 'select'>, id: string) {
    return db
      .select()
      .from(trainingEnvironments)
      .where(and(mine, eq(trainingEnvironments.id, id)))
      .get();
  }

  function requireEnvironment(tx: Tx, id: string): TrainingEnvironment {
    const found = findEnvironment(tx, id);
    if (!found) throw new EnvironmentError('not_found', 'ambiente não encontrado');
    return found;
  }

  /**
   * Um ambiente padrão só (AMB-08): marcar este desmarca o anterior na mesma transação. O anterior
   * também vai para a fila, para o aparelho e o servidor não divergirem se o envio deste falhar.
   */
  function unsetOtherDefaults(tx: Tx, keepId: string) {
    const others = tx
      .select()
      .from(trainingEnvironments)
      .where(
        and(mine, eq(trainingEnvironments.isDefault, true), ne(trainingEnvironments.id, keepId)),
      )
      .all();
    for (const other of others) {
      upsertRow(tx, ctx, 'training_environments', {
        ...other,
        isDefault: false,
        updatedAt: ctx.now(),
      });
    }
  }

  function writeEquipment(tx: Tx, environmentId: string, items: EquipmentItemInput[]) {
    const parsed = items.map((item) => equipmentItemInput.parse(item));
    const ids = parsed.map((item) => item.equipmentId);
    const catalog = new Map(
      ids.length === 0
        ? []
        : tx
            .select({ id: equipment.id, isImprovised: equipment.isImprovised })
            .from(equipment)
            .where(and(inArray(equipment.id, ids), isNull(equipment.deletedAt)))
            .all()
            .map((row) => [row.id, row.isImprovised]),
    );
    const current = new Map(
      tx
        .select()
        .from(environmentEquipment)
        .where(eq(environmentEquipment.environmentId, environmentId))
        .all()
        .map((row) => [row.equipmentId, row]),
    );
    const now = ctx.now();
    const wanted = new Set<string>();

    for (const item of parsed) {
      if (!catalog.has(item.equipmentId)) {
        throw new EnvironmentError(
          'unknown_equipment',
          `equipamento fora do catálogo: ${item.equipmentId}`,
        );
      }
      if (catalog.get(item.equipmentId) && item.safetyConfirmedAt === null) {
        throw new EnvironmentError(
          'improvised_needs_confirmation',
          'objeto improvisado precisa de confirmação de segurança',
        );
      }
      wanted.add(item.equipmentId);
      const existing = current.get(item.equipmentId);
      const row: EnvironmentEquipment = {
        environmentId,
        userId: ctx.userId,
        ...item,
        createdAt: existing?.createdAt ?? now,
        updatedAt: now,
        deletedAt: null,
      };
      const unchanged =
        existing &&
        existing.deletedAt === null &&
        existing.quantity === row.quantity &&
        JSON.stringify(existing.availableLoadsKg) === JSON.stringify(row.availableLoadsKg) &&
        existing.loadStepKg === row.loadStepKg &&
        existing.maxLoadKg === row.maxLoadKg &&
        existing.safetyConfirmedAt === row.safetyConfirmedAt;
      // Desmarcado antes e marcado de novo: a mesma linha volta (decisão 20, AMB-17).
      if (!unchanged) upsertRow(tx, ctx, 'environment_equipment', row);
    }
    for (const [equipmentId, row] of current) {
      if (!wanted.has(equipmentId) && row.deletedAt === null) {
        deleteRow(tx, ctx, 'environment_equipment', row);
      }
    }
  }

  return {
    /** Ambientes ativos: o padrão primeiro, depois por nome. */
    list: (): TrainingEnvironment[] =>
      ctx.db
        .select()
        .from(trainingEnvironments)
        .where(mine)
        .orderBy(desc(trainingEnvironments.isDefault), asc(trainingEnvironments.name))
        .all(),

    get: (id: string): TrainingEnvironment | null => findEnvironment(ctx.db, id) ?? null,

    getDefault: (): TrainingEnvironment | null =>
      ctx.db
        .select()
        .from(trainingEnvironments)
        .where(and(mine, eq(trainingEnvironments.isDefault, true)))
        .get() ?? null,

    /** Equipamentos marcados no ambiente. */
    equipmentOf: (environmentId: string): EnvironmentEquipment[] =>
      ctx.db
        .select()
        .from(environmentEquipment)
        .where(
          and(
            eq(environmentEquipment.environmentId, environmentId),
            eq(environmentEquipment.userId, ctx.userId),
            isNull(environmentEquipment.deletedAt),
          ),
        )
        .all(),

    create(
      input: EnvironmentInput & { isDefault?: boolean; equipment?: EquipmentItemInput[] },
    ): TrainingEnvironment {
      const fields = environmentInput.parse(input);
      return write(ctx, (tx) => {
        const now = ctx.now();
        const row: TrainingEnvironment = {
          id: ctx.newId(),
          userId: ctx.userId,
          ...fields,
          isDefault: input.isDefault ?? false,
          createdAt: now,
          updatedAt: now,
          deletedAt: null,
        };
        if (row.isDefault) unsetOtherDefaults(tx, row.id);
        upsertRow(tx, ctx, 'training_environments', row);
        writeEquipment(tx, row.id, input.equipment ?? []);
        return row;
      });
    },

    update(id: string, input: Partial<EnvironmentInput>): TrainingEnvironment {
      return write(ctx, (tx) => {
        const existing = requireEnvironment(tx, id);
        const fields = environmentInput.parse({ ...existing, ...input });
        const row: TrainingEnvironment = { ...existing, ...fields, updatedAt: ctx.now() };
        upsertRow(tx, ctx, 'training_environments', row);
        return row;
      });
    },

    /** Edita dados e lista de equipamentos juntos, numa transação só. */
    save(
      id: string,
      input: Partial<EnvironmentInput> & { equipment: EquipmentItemInput[] },
    ): TrainingEnvironment {
      const { equipment: items, ...fields } = input;
      return write(ctx, (tx) => {
        const existing = requireEnvironment(tx, id);
        const parsed = environmentInput.parse({ ...existing, ...fields });
        const row: TrainingEnvironment = { ...existing, ...parsed, updatedAt: ctx.now() };
        upsertRow(tx, ctx, 'training_environments', row);
        writeEquipment(tx, id, items);
        return row;
      });
    },

    setDefault(id: string): void {
      write(ctx, (tx) => {
        const existing = requireEnvironment(tx, id);
        unsetOtherDefaults(tx, id);
        if (!existing.isDefault) {
          upsertRow(tx, ctx, 'training_environments', {
            ...existing,
            isDefault: true,
            updatedAt: ctx.now(),
          });
        }
      });
    },

    /** Troca a lista de equipamentos: o que saiu é desmarcado, o que entrou ou mudou é gravado. */
    setEquipment(environmentId: string, items: EquipmentItemInput[]): void {
      write(ctx, (tx) => {
        requireEnvironment(tx, environmentId);
        writeEquipment(tx, environmentId, items);
      });
    },

    /**
     * Exclui o ambiente (decisão 31). Os equipamentos dele deixam de aparecer junto. Se era o
     * padrão, o primeiro dos que sobram, pelo nome, vira o padrão na mesma transação (decisão 84).
     */
    remove(id: string): void {
      write(ctx, (tx) => {
        const existing = requireEnvironment(tx, id);
        deleteRow(tx, ctx, 'training_environments', existing);
        if (!existing.isDefault) return;
        const next = tx
          .select()
          .from(trainingEnvironments)
          .where(and(mine, ne(trainingEnvironments.id, id)))
          .orderBy(asc(trainingEnvironments.name), asc(trainingEnvironments.id))
          .get();
        if (next) {
          upsertRow(tx, ctx, 'training_environments', {
            ...next,
            isDefault: true,
            updatedAt: ctx.now(),
          });
        }
      });
    },
  };
}
