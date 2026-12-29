import { getTableColumns, getTableName, is } from 'drizzle-orm';
import { SQLiteTable, type SQLiteColumn } from 'drizzle-orm/sqlite-core';

import * as schema from '../local/schema';
import contract from './sync-tables.json';

/**
 * Ponte entre o SQLite do app e o contrato de sincronização (`sync-tables.json`, copiado do
 * forja-backend). O servidor fala em nomes de coluna (`is_default`); o Drizzle, em propriedades
 * (`isDefault`), já com booleanos e JSON decodificados.
 */
export type SyncTableSpec = (typeof contract.tables)[number];
export type SyncTableName = SyncTableSpec['name'];

type Mapping = {
  spec: SyncTableSpec;
  table: SQLiteTable;
  /** nome da coluna → propriedade do Drizzle */
  property: Map<string, string>;
  column: Map<string, SQLiteColumn>;
};

const tablesByName = new Map<string, SQLiteTable>();
for (const value of Object.values(schema)) {
  if (is(value, SQLiteTable)) tablesByName.set(getTableName(value), value);
}

const mappings = new Map<string, Mapping>();
for (const spec of contract.tables) {
  const table = tablesByName.get(spec.name);
  if (!table) throw new Error(`tabela do contrato sem schema local: ${spec.name}`);
  const property = new Map<string, string>();
  const column = new Map<string, SQLiteColumn>();
  for (const [key, col] of Object.entries(getTableColumns(table))) {
    property.set(col.name, key);
    column.set(col.name, col);
  }
  mappings.set(spec.name, { spec, table, property, column });
}

function mapping(name: string): Mapping {
  const found = mappings.get(name);
  if (!found) throw new Error(`tabela fora do contrato de sincronização: ${name}`);
  return found;
}

/** As tabelas do contrato, na ordem de recebimento (pais antes dos filhos). */
export const SYNC_TABLES: readonly SyncTableSpec[] = [...contract.tables].sort(
  (a, b) => a.position - b.position,
);

export function syncSpec(name: SyncTableName | string): SyncTableSpec {
  return mapping(name).spec;
}

export function syncTable(name: SyncTableName | string): SQLiteTable {
  return mapping(name).table;
}

/** Coluna do Drizzle pelo nome no banco, para montar consultas genéricas. */
export function syncColumn(name: SyncTableName | string, column: string): SQLiteColumn {
  const found = mapping(name).column.get(column);
  if (!found) throw new Error(`coluna ${column} não existe em ${name}`);
  return found;
}

type LocalRow = Record<string, unknown>;

/** Linha local → formato do servidor, só com as colunas pedidas (por padrão, as que vão no envio). */
export function toServer(
  name: SyncTableName | string,
  row: LocalRow,
  columns: readonly string[] = mapping(name).spec.pushColumns,
): Record<string, unknown> {
  const { property } = mapping(name);
  const out: Record<string, unknown> = {};
  for (const column of columns) {
    const key = property.get(column)!;
    out[column] = row[key] ?? null;
  }
  return out;
}

/** Linha do servidor (todas as colunas do contrato) → valores para gravar com o Drizzle. */
export function fromServer(name: SyncTableName | string, row: Record<string, unknown>): LocalRow {
  const { spec, property } = mapping(name);
  const out: LocalRow = {};
  for (const column of spec.columns) {
    if (!(column in row)) throw new Error(`linha de ${name} sem a coluna ${column}`);
    out[property.get(column)!] = row[column];
  }
  return out;
}

/**
 * Identificador canônico da linha na fila (`row_id`): os valores da chave, na ordem da chave, em
 * JSON. Aceita a linha local (propriedades) ou a do servidor (colunas).
 */
export function rowId(
  name: SyncTableName | string,
  row: LocalRow,
  form: 'local' | 'server' = 'local',
): string {
  const { spec, property } = mapping(name);
  return JSON.stringify(
    spec.key.map((column) => row[form === 'local' ? property.get(column)! : column]),
  );
}
