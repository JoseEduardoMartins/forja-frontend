import { and, count, eq, inArray, sql } from 'drizzle-orm';
import type { SQLiteTable } from 'drizzle-orm/sqlite-core';

import type { LocalDb } from '../local/catalog';
import type { LocalContext, Tx } from '../local/context';
import { syncOutbox } from '../local/schema';
import { rowId, syncColumn, syncSpec, syncTable, toServer, type SyncTableName } from './tables';

export type OutboxItem = typeof syncOutbox.$inferSelect;

/**
 * Grava a linha no SQLite e põe o envio na fila, na mesma transação (`tx`). O item leva a linha
 * inteira, com as colunas do contrato: no servidor vale a última alteração recebida.
 */
export function upsertRow(
  tx: Tx,
  ctx: LocalContext,
  name: SyncTableName,
  row: Record<string, unknown>,
): void {
  const spec = syncSpec(name);
  if (!spec.push) throw new Error(`${name} não é enviada pelo app`);
  const table = syncTable(name) as SQLiteTable;
  const target = spec.key.map((column) => syncColumn(name, column));
  tx.insert(table).values(row).onConflictDoUpdate({ target, set: row }).run();
  enqueue(tx, ctx, name, 'upsert', row);
}

/** A condição `chave = valores da linha`, para consultas genéricas. */
export function keyWhere(name: SyncTableName, row: Record<string, unknown>) {
  const values = toServer(name, row, syncSpec(name).key);
  return and(...syncSpec(name).key.map((column) => eq(syncColumn(name, column), values[column])));
}

/**
 * Exclusão no aparelho (decisão 31): a linha recebe `deleted_at`, as telas a escondem e a fila manda
 * `delete`. Nada some do SQLite antes da confirmação do servidor.
 */
export function deleteRow(
  tx: Tx,
  ctx: LocalContext,
  name: SyncTableName,
  row: Record<string, unknown>,
): void {
  const now = ctx.now();
  tx.update(syncTable(name) as SQLiteTable)
    .set({ deletedAt: now, updatedAt: now })
    .where(keyWhere(name, row))
    .run();
  enqueue(tx, ctx, name, 'delete', row);
}

/** Põe um item na fila. Na exclusão, o envio leva só a chave (o servidor preenche o dono). */
export function enqueue(
  tx: Tx,
  ctx: LocalContext,
  name: SyncTableName,
  operation: 'upsert' | 'delete',
  row: Record<string, unknown>,
): void {
  const spec = syncSpec(name);
  const payload =
    operation === 'upsert'
      ? toServer(name, row)
      : toServer(
          name,
          row,
          spec.key.filter((column) => column !== spec.owner),
        );
  tx.insert(syncOutbox)
    .values({
      mutationId: ctx.newId(),
      tableName: name,
      rowId: rowId(name, row),
      operation,
      payload,
      createdAt: ctx.now(),
    })
    .run();
}

/** Itens a enviar, na ordem em que foram gravados (rowid: dois itens no mesmo milissegundo não trocam de lugar). */
export function pendingItems(db: LocalDb, limit = 100): OutboxItem[] {
  return db
    .select()
    .from(syncOutbox)
    .where(eq(syncOutbox.status, 'pending'))
    .orderBy(sql`rowid`)
    .limit(limit)
    .all();
}

export function outboxCount(db: LocalDb, status?: OutboxItem['status']): number {
  const query = db.select({ n: count() }).from(syncOutbox);
  return (status ? query.where(eq(syncOutbox.status, status)) : query).get()?.n ?? 0;
}

/** A linha tem envio na fila (pendente ou bloqueado)? O recebimento não a sobrescreve (SIN-07). */
export function hasQueued(db: Pick<LocalDb, 'select'>, name: string, id: string): boolean {
  return (
    (db
      .select({ n: count() })
      .from(syncOutbox)
      .where(and(eq(syncOutbox.tableName, name), eq(syncOutbox.rowId, id)))
      .get()?.n ?? 0) > 0
  );
}

/** Tira da fila só o que o servidor confirmou. */
export function removeConfirmed(db: LocalDb, mutationIds: string[]): void {
  if (mutationIds.length === 0) return;
  db.delete(syncOutbox).where(inArray(syncOutbox.mutationId, mutationIds)).run();
}

/** "Tentar de novo": os itens bloqueados voltam a esperar envio (o dado local nunca foi mexido). */
export function retryBlocked(db: LocalDb): number {
  const blocked = outboxCount(db, 'blocked');
  db.update(syncOutbox).set({ status: 'pending' }).where(eq(syncOutbox.status, 'blocked')).run();
  return blocked;
}
