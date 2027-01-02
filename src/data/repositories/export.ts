import { and, eq, inArray, isNull } from 'drizzle-orm';

import type { LocalContext } from '../local/context';
import { SYNC_TABLES, syncColumn, syncTable, toServer } from '../sync/tables';

/** Tabelas do exercício próprio que pertencem ao dono pelo exercício, não por `user_id`. */
const EXERCISE_CHILDREN = ['exercise_muscles', 'exercise_equipment', 'exercise_contraindications'];

export const EXPORT_FORMAT = 'forja-dados';
export const EXPORT_VERSION = 1;

export type ExportDocument = {
  format: typeof EXPORT_FORMAT;
  version: typeof EXPORT_VERSION;
  exportedAt: string;
  /** Linhas por tabela, com os nomes de coluna do banco. */
  tables: Record<string, Record<string, unknown>[]>;
};

/**
 * Os dados do usuário para exportar (USR-09, decisão 150), do que está no aparelho. Vêm todas as
 * tabelas do contrato de sincronização com dono (`user_id` ou o `owner_id` do exercício próprio) e
 * as partes do exercício próprio; fica de fora o catálogo global, as linhas apagadas e o que é só
 * do aparelho (fila, cursores, rascunho).
 */
export function createExportRepository(ctx: LocalContext) {
  const rows = (name: string, where: Parameters<typeof and>[number]) =>
    (
      ctx.db
        .select()
        .from(syncTable(name))
        .where(and(where, isNull(syncColumn(name, 'deleted_at'))))
        .all() as Record<string, unknown>[]
    ).map((row) => {
      const spec = SYNC_TABLES.find((t) => t.name === name)!;
      return toServer(name, row, spec.columns);
    });

  return {
    build(): ExportDocument {
      const tables: ExportDocument['tables'] = {};
      for (const spec of SYNC_TABLES) {
        if (!spec.owner) continue;
        tables[spec.name] = rows(spec.name, eq(syncColumn(spec.name, spec.owner), ctx.userId));
      }
      const own = (tables.exercises ?? []).map((e) => e.id as string);
      for (const name of EXERCISE_CHILDREN) {
        tables[name] =
          own.length === 0 ? [] : rows(name, inArray(syncColumn(name, 'exercise_id'), own));
      }
      return {
        format: EXPORT_FORMAT,
        version: EXPORT_VERSION,
        exportedAt: ctx.now(),
        tables,
      };
    },
  };
}
