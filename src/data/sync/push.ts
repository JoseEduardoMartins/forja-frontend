import { and, eq, inArray, isNull, sql } from 'drizzle-orm';
import type { SQLiteTable } from 'drizzle-orm/sqlite-core';

import type { LocalDb } from '../local/catalog';
import { syncCursors, syncOutbox } from '../local/schema';
import { parentRows, rowRef } from './dependencies';
import type { OutboxItem } from './outbox';
import { syncColumn, syncSpec, syncTable } from './tables';
import { SyncTransportError, type SyncTransport } from './transport';
import { logger } from '../logger';

export const PUSH_BATCH_SIZE = 100;

/**
 * Itens prontos para envio, na ordem de gravação. Um item bloqueado segura os itens da mesma linha
 * e os que apontam para ela (e, em cadeia, os que apontam para esses); o resto segue (decisão 29).
 */
export function sendableItems(db: LocalDb, limit = PUSH_BATCH_SIZE): OutboxItem[] {
  const queued = db
    .select()
    .from(syncOutbox)
    .orderBy(sql`rowid`)
    .all();
  const held = new Set<string>();
  const ready: OutboxItem[] = [];
  for (const item of queued) {
    const own = rowRef(item.tableName, item.rowId);
    const waits =
      item.status === 'blocked' ||
      held.has(own) ||
      parentRows(item.tableName, item.payload).some((parent) => held.has(parent));
    if (waits) {
      held.add(own);
      continue;
    }
    ready.push(item);
    if (ready.length === limit) break;
  }
  return ready;
}

export type PushOutcome = { sent: number; confirmed: number; blocked: number };

/**
 * Envia a fila em lotes, em ordem, até não sobrar item pronto. Só tira da fila o que o servidor
 * confirmou (`applied`, `duplicate`, `superseded`). `rejected` vira bloqueado; `retry` e falha de
 * rede param o envio e voltam como erro de rede, para a espera crescente.
 */
export async function pushOutbox(
  db: LocalDb,
  transport: SyncTransport,
  now: () => string,
): Promise<PushOutcome> {
  const outcome: PushOutcome = { sent: 0, confirmed: 0, blocked: 0 };
  for (;;) {
    const batch = sendableItems(db);
    if (batch.length === 0) return outcome;
    const results = await transport.push(
      batch.map((item) => ({
        mutation_id: item.mutationId,
        table_name: item.tableName,
        operation: item.operation,
        payload: item.payload,
      })),
    );
    const byId = new Map(batch.map((item) => [item.mutationId, item]));
    let transient: string | null = null;

    db.transaction((tx) => {
      const confirmed: string[] = [];
      // Linhas recusadas neste lote: um item recusado que depende delas só esperava o outro.
      const held = new Set<string>();
      for (const result of results) {
        const item = byId.get(result.mutation_id);
        if (!item) continue;
        const own = rowRef(item.tableName, item.rowId);
        const dependent =
          held.has(own) ||
          parentRows(item.tableName, item.payload).some((parent) => held.has(parent));
        if (result.status === 'applied' || result.status === 'duplicate') {
          confirmed.push(item.mutationId);
        } else if (result.status === 'superseded') {
          // A linha foi excluída no servidor e a exclusão vence: aqui ela já passa a excluída, e o
          // cursor da tabela volta ao início para a versão do servidor chegar neste mesmo ciclo.
          const spec = syncSpec(item.tableName);
          tx.update(syncTable(item.tableName) as SQLiteTable)
            .set({ deletedAt: now() })
            .where(
              and(
                ...spec.key.map((column) =>
                  eq(syncColumn(item.tableName, column), item.payload[column]),
                ),
                isNull(syncColumn(item.tableName, 'deleted_at')),
              ),
            )
            .run();
          tx.delete(syncCursors).where(eq(syncCursors.tableName, item.tableName)).run();
          confirmed.push(item.mutationId);
        } else {
          const error = [result.code, result.message].filter(Boolean).join(': ') || result.status;
          const blocks = result.status === 'rejected' && !dependent;
          if (result.status === 'rejected') held.add(own);
          tx.update(syncOutbox)
            .set({
              status: blocks ? 'blocked' : 'pending',
              attempts: item.attempts + 1,
              lastError: dependent ? `aguarda um item bloqueado (${error})` : error,
            })
            .where(eq(syncOutbox.mutationId, item.mutationId))
            .run();
          if (blocks) {
            outcome.blocked += 1;
            logger.warn('sync.item_blocked', { table: item.tableName, code: result.code });
          } else if (result.status === 'retry') transient ??= error;
        }
      }
      if (confirmed.length > 0)
        tx.delete(syncOutbox).where(inArray(syncOutbox.mutationId, confirmed)).run();
      outcome.confirmed += confirmed.length;
    });
    outcome.sent += batch.length;

    if (transient !== null) throw new SyncTransportError('network', transient);
    // Um lote que não andou (nenhuma resposta reconhecida) não pode virar laço infinito.
    if (results.every((result) => !byId.has(result.mutation_id))) {
      throw new SyncTransportError('server', 'resposta do envio sem os itens enviados');
    }
  }
}
