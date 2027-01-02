import { randomUUID } from 'node:crypto';

import { applyEmbeddedCatalog } from '../../src/data/local/catalog';
import { write, type LocalContext } from '../../src/data/local/context';
import { createBodyMeasurementsRepository } from '../../src/data/repositories/body-measurements';
import { createCatalogRepository } from '../../src/data/repositories/catalog';
import { createCustomExercisesRepository } from '../../src/data/repositories/custom-exercises';
import { createEnvironmentsRepository } from '../../src/data/repositories/environments';
import { createHistoryRepository } from '../../src/data/repositories/history';
import { createPlansRepository } from '../../src/data/repositories/plans';
import {
  createPreferencesRepository,
  createProfileRepository,
} from '../../src/data/repositories/profile';
import { createSessionEnd } from '../../src/data/repositories/session-end';
import { createSessionsRepository } from '../../src/data/repositories/sessions';
import { createSuggestionsRepository } from '../../src/data/repositories/suggestions';
import { createSyncEngine } from '../../src/data/sync/engine';
import { upsertRow } from '../../src/data/sync/outbox';
import { fromServer, SYNC_TABLES, type SyncTableName } from '../../src/data/sync/tables';
import { createSupabaseTransport, type SyncTransport } from '../../src/data/sync/transport';
import { openAuthDevice } from './auth-device';
import { createLocalDb } from './local-db';
import { memorySecureStore } from './memory-secure-store';
import { fakeEmail, type LocalSupabase } from './supabase-local';

export type Account = { email: string; password: string; userId: string };

/** Conta fictícia nova no Supabase local, criada pelo cadastro normal. */
export async function createAccount(supabase: LocalSupabase, prefix = 'sync'): Promise<Account> {
  const email = fakeEmail(prefix);
  const password = 'senha-de-teste-1';
  const device = openAuthDevice(memorySecureStore().store, supabase);
  const result = await device.service.signUp(email, password);
  if (!result.ok || result.state.status !== 'active')
    throw new Error(`cadastro falhou: ${JSON.stringify(result)}`);
  return { email, password, userId: result.state.userId };
}

/**
 * Um aparelho com a conta: SQLite próprio (mesmas migrações e catálogo embutido), sessão própria e o
 * sincronizador de verdade falando com o Supabase local. `wrap` permite simular falhas na fronteira.
 */
export async function openSyncDevice(
  supabase: LocalSupabase,
  account: Account,
  options: { wrap?: (transport: SyncTransport) => SyncTransport; pageSize?: number } = {},
) {
  const auth = openAuthDevice(memorySecureStore().store, supabase);
  const signIn = await auth.service.signIn(account.email, account.password);
  if (!signIn.ok) throw new Error(`login falhou: ${signIn.failure}`);
  const { db } = createLocalDb();
  applyEmbeddedCatalog(db);
  let tick = 0;
  const ctx: LocalContext = {
    db,
    userId: account.userId,
    now: () => new Date(Date.UTC(2027, 2, 10, 12, 0, tick++)).toISOString(),
    newId: randomUUID,
  };
  const base = createSupabaseTransport(auth.client);
  const transport = options.wrap ? options.wrap(base) : base;
  let clock = Date.UTC(2027, 2, 10, 12);
  const engine = createSyncEngine({
    db,
    transport,
    clock: () => (clock += 1),
    pageSize: options.pageSize,
  });
  return {
    ctx,
    db,
    engine,
    client: auth.client,
    profile: createProfileRepository(ctx),
    measurements: createBodyMeasurementsRepository(ctx),
    environments: createEnvironmentsRepository(ctx),
    customExercises: createCustomExercisesRepository(ctx),
    plans: createPlansRepository(ctx),
    sessions: createSessionsRepository(ctx),
    sessionEnd: createSessionEnd(ctx),
    suggestions: createSuggestionsRepository(ctx),
    history: createHistoryRepository(ctx),
    preferences: createPreferencesRepository(ctx),
    catalog: createCatalogRepository(db),
    /** "Sincronizar agora". */
    sync: () => engine.sync({ force: true }),
    /** Grava uma linha no formato do servidor, sem passar pelas regras dos repositórios. */
    raw(table: SyncTableName, row: Record<string, unknown>) {
      const values = fromServer(table, { user_id: account.userId, updated_at: ctx.now(), ...row });
      write(ctx, (tx) => upsertRow(tx, ctx, table, values));
    },
  };
}

export type SyncDevice = Awaited<ReturnType<typeof openSyncDevice>>;

/** Todas as tabelas sincronizadas do aparelho, em ordem estável, para comparar aparelhos. */
export function userSnapshot(device: SyncDevice): Record<string, unknown[]> {
  const out: Record<string, unknown[]> = {};
  for (const spec of SYNC_TABLES) {
    const rows = device.db.$client
      .prepare(`select * from "${spec.name}" order by ${spec.key.map((k) => `"${k}"`).join(', ')}`)
      .all();
    out[spec.name] = rows;
  }
  return out;
}
