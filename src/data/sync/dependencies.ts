import { getTableConfig, type SQLiteTable } from 'drizzle-orm/sqlite-core';

import { SYNC_TABLES, syncSpec, syncTable } from './tables';

type Reference = { parent: string; columns: string[] };

/**
 * Para cada tabela sincronizada, as linhas de que ela depende pelas chaves estrangeiras do schema
 * local: o equipamento aponta para o ambiente, o exercício do treino para o treino… Só entram as
 * referências à chave inteira de outra tabela sincronizada.
 */
const references = new Map<string, Reference[]>();
const syncNames = new Set(SYNC_TABLES.map((spec) => spec.name));
for (const spec of SYNC_TABLES) {
  const refs: Reference[] = [];
  for (const fk of getTableConfig(syncTable(spec.name) as SQLiteTable).foreignKeys) {
    const ref = fk.reference();
    const parent = getTableConfig(ref.foreignTable).name;
    if (!syncNames.has(parent) || parent === spec.name) continue;
    const parentKey = syncSpec(parent).key;
    const foreign = ref.foreignColumns.map((c) => c.name);
    if (foreign.length !== parentKey.length || !parentKey.every((k) => foreign.includes(k)))
      continue;
    // Colunas do filho na ordem da chave do pai.
    const columns = parentKey.map((k) => ref.columns[foreign.indexOf(k)]!.name);
    refs.push({ parent, columns });
  }
  references.set(spec.name, refs);
}

/** Linhas (tabela + row_id canônico) a que um envio aponta, pelos valores do payload. */
export function parentRows(table: string, payload: Record<string, unknown>): string[] {
  const out: string[] = [];
  for (const ref of references.get(table) ?? []) {
    const values = ref.columns.map((column) => payload[column]);
    if (values.some((value) => value === undefined || value === null)) continue;
    out.push(rowRef(ref.parent, JSON.stringify(values)));
  }
  return out;
}

export const rowRef = (table: string, rowId: string) => `${table} ${rowId}`;
