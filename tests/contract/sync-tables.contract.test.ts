/**
 * @jest-environment node
 */
import syncTables from '../../src/data/sync/sync-tables.json';
import { contentHash } from '../support/content-hash';
import { createLocalDb } from '../support/local-db';

type ColumnInfo = { name: string; pk: number };

// SIN-29: o SQLite do app tem as mesmas tabelas e colunas sincronizadas que o Postgres e a RPC.
describe('SIN-29: SQLite igual ao contrato de sincronização', () => {
  const { sqlite } = createLocalDb();
  const columnsOf = (table: string) =>
    sqlite.prepare(`select name, pk from pragma_table_info(?)`).all(table) as ColumnInfo[];

  it('SIN-29: a cópia do contrato confere com o hash gravado pelo backend', () => {
    expect(contentHash(syncTables)).toBe(syncTables.hash);
  });

  it.each(syncTables.tables.map((t) => [t.name, t] as const))(
    'SIN-29: %s tem exatamente as colunas do contrato',
    (_name, table) => {
      expect(
        columnsOf(table.name)
          .map((c) => c.name)
          .sort(),
      ).toEqual([...table.columns].sort());
    },
  );

  it.each(syncTables.tables.map((t) => [t.name, t] as const))(
    'SIN-29: %s tem a mesma chave primária, na mesma ordem',
    (_name, table) => {
      const key = columnsOf(table.name)
        .filter((c) => c.pk > 0)
        .sort((a, b) => a.pk - b.pk)
        .map((c) => c.name);
      expect(key).toEqual(table.key);
    },
  );

  it('SIN-29: fora do contrato, só as tabelas locais da sincronização', () => {
    const tables = (
      sqlite
        .prepare(`select name from sqlite_master where type = 'table' and name not like 'sqlite_%'`)
        .all() as { name: string }[]
    )
      .map((t) => t.name)
      .filter((name) => !syncTables.tables.some((t) => t.name === name))
      .sort();
    expect(tables).toEqual(['__drizzle_migrations', 'local_meta', 'sync_cursors', 'sync_outbox']);
  });

  it('SIN-29: a fila de envio tem os campos do documento', () => {
    expect(
      columnsOf('sync_outbox')
        .map((c) => c.name)
        .sort(),
    ).toEqual([
      'attempts',
      'created_at',
      'last_error',
      'mutation_id',
      'operation',
      'payload',
      'row_id',
      'status',
      'table_name',
    ]);
  });
});
