import { defineConfig } from 'drizzle-kit';

// Migrações do SQLite do aparelho. As mesmas pastas servem ao app (migrations.js, driver expo) e
// aos testes em Node (better-sqlite3 lê os .sql e o meta/_journal.json).
export default defineConfig({
  dialect: 'sqlite',
  driver: 'expo',
  schema: './src/data/local/schema.ts',
  out: './src/data/local/migrations',
});
