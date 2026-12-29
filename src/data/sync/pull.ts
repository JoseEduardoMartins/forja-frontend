import { eq } from 'drizzle-orm';
import type { SQLiteTable } from 'drizzle-orm/sqlite-core';

import type { LocalDb } from '../local/catalog';
import { syncCursors } from '../local/schema';
import { hasQueued } from './outbox';
import { fromServer, rowId, SYNC_TABLES, syncColumn, syncSpec, syncTable } from './tables';
import type { PullCursor, SyncTransport } from './transport';

export const PULL_PAGE_SIZE = 200;
/** A cada ciclo o cursor volta 5 minutos, para não perder transações confirmadas fora de ordem. */
export const PULL_LOOKBACK_MS = 5 * 60_000;

/**
 * O cursor recuado em 5 min. O `updated_at` do servidor tem microssegundos; o Date só guarda
 * milissegundos, então recua mais 1 ms: assim nenhuma linha dos últimos 5 min fica de fora,
 * qualquer que seja a chave.
 */
export function lookback(cursor: PullCursor): PullCursor {
  const ms = Date.parse(cursor.updated_at);
  if (Number.isNaN(ms)) throw new Error(`cursor com data inválida: ${cursor.updated_at}`);
  return { updated_at: new Date(ms - PULL_LOOKBACK_MS - 1).toISOString(), key: cursor.key };
}

export function readCursor(db: Pick<LocalDb, 'select'>, table: string): PullCursor | null {
  const row = db.select().from(syncCursors).where(eq(syncCursors.tableName, table)).get();
  return row?.afterUpdatedAt && row.afterKey
    ? { updated_at: row.afterUpdatedAt, key: row.afterKey }
    : null;
}

/**
 * Aplica uma página e avança o cursor na mesma transação (SIN-18). Linha com envio na fila não é
 * sobrescrita (SIN-07): a versão local vai para o servidor, e a dele volta depois.
 */
export function applyPage(
  db: LocalDb,
  table: string,
  rows: Record<string, unknown>[],
  next: PullCursor | null,
): { applied: number; kept: number } {
  const spec = syncSpec(table);
  const target = spec.key.map((column) => syncColumn(table, column));
  let applied = 0;
  let kept = 0;
  db.transaction((tx) => {
    for (const row of rows) {
      if (hasQueued(tx, table, rowId(table, row, 'server'))) {
        kept += 1;
        continue;
      }
      const values = fromServer(table, row);
      tx.insert(syncTable(table) as SQLiteTable)
        .values(values)
        .onConflictDoUpdate({ target, set: values })
        .run();
      applied += 1;
    }
    if (next) {
      const cursor = { afterUpdatedAt: next.updated_at, afterKey: next.key };
      tx.insert(syncCursors)
        .values({ tableName: table, ...cursor })
        .onConflictDoUpdate({ target: syncCursors.tableName, set: cursor })
        .run();
    }
  });
  return { applied, kept };
}

/** Recebe todas as tabelas, pais antes dos filhos, página por página. */
export async function pullAll(
  db: LocalDb,
  transport: SyncTransport,
  pageSize = PULL_PAGE_SIZE,
): Promise<{ applied: number; kept: number }> {
  const total = { applied: 0, kept: 0 };
  for (const spec of SYNC_TABLES) {
    const stored = readCursor(db, spec.name);
    let after = stored ? lookback(stored) : null;
    for (;;) {
      const page = await transport.pull(spec.name, after, pageSize);
      const result = applyPage(db, spec.name, page.rows, page.next);
      total.applied += result.applied;
      total.kept += result.kept;
      if (!page.has_more || !page.next) break;
      after = page.next;
    }
  }
  return total;
}
