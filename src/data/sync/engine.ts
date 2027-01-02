import { eq } from 'drizzle-orm';

import type { LocalDb } from '../local/catalog';
import { localMeta } from '../local/schema';
import { logger } from '../logger';
import { backoffDelay } from './backoff';
import { outboxCount } from './outbox';
import { pullAll } from './pull';
import { pushOutbox } from './push';
import { SyncTransportError, type SyncTransport } from './transport';

const LAST_SYNC_KEY = 'sync.last_synced_at';

export type SyncState = {
  /** Uma sincronização está em andamento. */
  running: boolean;
  /** Fim da última sincronização completa (envio + recebimento), em ISO. */
  lastSyncedAt: string | null;
  /** Itens esperando envio e itens bloqueados por erro de validação. */
  pending: number;
  blocked: number;
  /** Último problema: sem rede (com espera), sessão recusada ou servidor. */
  problem: 'network' | 'unauthorized' | 'server' | null;
  /** Falhas seguidas e quando a próxima tentativa automática é permitida (ms do relógio). */
  failures: number;
  retryAt: number | null;
};

export type SyncResult =
  | { status: 'synced' }
  | { status: 'waiting'; retryAt: number }
  | { status: 'failed'; problem: 'network' | 'unauthorized' | 'server' };

export type SyncEngineOptions = {
  db: LocalDb;
  transport: SyncTransport;
  /** Relógio em ms, injetado (espera crescente). */
  clock: () => number;
  /** Linhas por página no recebimento (padrão 200, decisão 30). */
  pageSize?: number;
};

/**
 * Único módulo que troca dados de treino com o servidor: envia a fila e depois recebe as tabelas.
 * Uma sincronização por vez; chamadas durante uma em andamento recebem o mesmo resultado.
 */
export function createSyncEngine({ db, transport, clock, pageSize }: SyncEngineOptions) {
  const iso = () => new Date(clock()).toISOString();
  const listeners = new Set<(state: SyncState) => void>();
  let running: Promise<SyncResult> | null = null;
  let failures = 0;
  let retryAt: number | null = null;
  let problem: SyncState['problem'] = null;

  function getState(): SyncState {
    return {
      running: running !== null,
      lastSyncedAt:
        db.select().from(localMeta).where(eq(localMeta.key, LAST_SYNC_KEY)).get()?.value ?? null,
      pending: outboxCount(db, 'pending'),
      blocked: outboxCount(db, 'blocked'),
      problem,
      failures,
      retryAt,
    };
  }

  const emit = () => {
    const state = getState();
    for (const listener of listeners) listener(state);
  };

  async function run(): Promise<SyncResult> {
    try {
      const pushed = await pushOutbox(db, transport, iso);
      // Envio aceito: a espera crescente volta ao início (decisão 30).
      if (pushed.confirmed > 0 || pushed.sent === 0) failures = 0;
      await pullAll(db, transport, pageSize);
      const now = iso();
      db.insert(localMeta)
        .values({ key: LAST_SYNC_KEY, value: now })
        .onConflictDoUpdate({ target: localMeta.key, set: { value: now } })
        .run();
      failures = 0;
      retryAt = null;
      problem = null;
      return { status: 'synced' };
    } catch (error) {
      if (!(error instanceof SyncTransportError)) throw error;
      problem = error.kind;
      logger.warn('sync.failed', { kind: error.kind, attempt: failures + 1 });
      if (error.kind === 'unauthorized') {
        // Espera a pessoa entrar de novo; não conta como falha de rede.
        retryAt = null;
      } else {
        failures += 1;
        retryAt = clock() + backoffDelay(failures);
      }
      return { status: 'failed', problem: error.kind };
    }
  }

  return {
    getState,

    subscribe(listener: (state: SyncState) => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },

    /** Avisa quem acompanha (indicador) depois de uma gravação local. */
    notifyLocalChange: emit,

    /**
     * Sincroniza agora. Durante a espera crescente, só `force` (o botão "Sincronizar agora")
     * passa na frente.
     */
    sync({ force = false }: { force?: boolean } = {}): Promise<SyncResult> {
      if (running) return running;
      if (!force && retryAt !== null && clock() < retryAt) {
        return Promise.resolve({ status: 'waiting', retryAt });
      }
      running = run().finally(() => {
        running = null;
        emit();
      });
      emit();
      return running;
    },
  };
}

export type SyncEngine = ReturnType<typeof createSyncEngine>;
