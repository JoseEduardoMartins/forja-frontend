import { join } from 'node:path';

import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';

import { localDatabaseName } from '../../src/data/local/database-name';
import * as schema from '../../src/data/local/schema';

export const MIGRATIONS_FOLDER = join(__dirname, '..', '..', 'src', 'data', 'local', 'migrations');

/**
 * SQLite real em memória com as mesmas migrações do app (drizzle-kit). Comportamentos próprios do
 * expo-sqlite ficam para os testes ponta a ponta.
 */
export function createLocalDb() {
  const sqlite = new Database(':memory:');
  sqlite.pragma('foreign_keys = ON');
  const db = drizzle(sqlite, { schema });
  migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });
  return { db, sqlite };
}

/**
 * Banco do usuário num arquivo de verdade, com o mesmo nome que o app usa (um arquivo por conta).
 * Serve para os testes de troca de conta.
 */
export function openUserDbFile(dir: string, userId: string) {
  const sqlite = new Database(join(dir, localDatabaseName(userId)));
  sqlite.pragma('foreign_keys = ON');
  const db = drizzle(sqlite, { schema });
  migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });
  return { db, sqlite };
}
