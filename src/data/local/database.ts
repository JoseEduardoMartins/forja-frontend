import { drizzle, type ExpoSQLiteDatabase } from 'drizzle-orm/expo-sqlite';
import { migrate } from 'drizzle-orm/expo-sqlite/migrator';
import { openDatabaseSync, type SQLiteDatabase } from 'expo-sqlite';

import { localDatabaseName } from './database-name';
import migrations from './migrations/migrations';
import * as schema from './schema';

export type LocalDatabase = ExpoSQLiteDatabase<typeof schema> & { $client: SQLiteDatabase };

/**
 * Abre o banco do usuário no aparelho e aplica as migrações pendentes. As chaves estrangeiras do
 * SQLite valem por conexão, então são ligadas aqui, antes de qualquer uso.
 */
export async function openLocalDatabase(userId: string): Promise<LocalDatabase> {
  const sqlite = openDatabaseSync(localDatabaseName(userId));
  sqlite.execSync('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
  const db = drizzle(sqlite, { schema });
  await migrate(db, migrations);
  return db;
}
