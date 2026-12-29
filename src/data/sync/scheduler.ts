import type { SyncEngine, SyncResult } from './engine';

/** Espera depois de uma alteração local, para juntar várias gravações num envio só. */
export const LOCAL_CHANGE_DELAY_MS = 3_000;

export type Timers = {
  setTimeout(fn: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
  /** Agora, em ms (o mesmo relógio do sincronizador). */
  now(): number;
};

/**
 * Quando sincronizar (continuação, seção 2.3): ao abrir, ao voltar para o primeiro plano, ao
 * recuperar a conexão, poucos segundos após uma alteração e por ação manual. Nada roda em segundo
 * plano: com o app fechado ou em segundo plano, os temporizadores param.
 */
export function createSyncScheduler(engine: SyncEngine, timers: Timers) {
  let online = true;
  let foreground = true;
  let changeTimer: unknown = null;
  let retryTimer: unknown = null;
  let disposed = false;

  const clear = (handle: unknown) => {
    if (handle !== null) timers.clearTimeout(handle);
  };

  /** Depois de uma falha de rede, tenta de novo quando a espera acabar (só em primeiro plano). */
  function afterResult(result: SyncResult) {
    clear(retryTimer);
    retryTimer = null;
    if (disposed || !foreground) return;
    const retryAt = result.status === 'waiting' ? result.retryAt : engine.getState().retryAt;
    if (retryAt === null || (result.status === 'failed' && result.problem === 'unauthorized'))
      return;
    retryTimer = timers.setTimeout(
      () => {
        retryTimer = null;
        void automatic();
      },
      Math.max(0, retryAt - timers.now()),
    );
  }

  async function automatic(force = false): Promise<SyncResult | null> {
    if (disposed || !online || !foreground) return null;
    const result = await engine.sync({ force });
    afterResult(result);
    return result;
  }

  return {
    /** Ao abrir o app (ou trocar de conta). */
    onOpen: () => automatic(),

    onForeground(active: boolean) {
      foreground = active;
      if (active) return automatic();
      clear(retryTimer);
      clear(changeTimer);
      retryTimer = changeTimer = null;
      return Promise.resolve(null);
    },

    /** A volta da internet é motivo novo: passa na frente da espera das falhas de rede. */
    onConnectivity(isOnline: boolean) {
      const cameBack = isOnline && !online;
      online = isOnline;
      return cameBack ? automatic(true) : Promise.resolve(null);
    },

    /** Uma gravação local: sincroniza poucos segundos depois, juntando as gravações seguidas. */
    onLocalChange() {
      engine.notifyLocalChange();
      if (disposed || !foreground) return;
      clear(changeTimer);
      changeTimer = timers.setTimeout(() => {
        changeTimer = null;
        void automatic();
      }, LOCAL_CHANGE_DELAY_MS);
    },

    /** "Sincronizar agora": passa na frente da espera crescente, mesmo sem saber se há rede. */
    async manual(): Promise<SyncResult> {
      clear(changeTimer);
      changeTimer = null;
      const result = await engine.sync({ force: true });
      afterResult(result);
      return result;
    },

    dispose() {
      disposed = true;
      clear(changeTimer);
      clear(retryTimer);
      changeTimer = retryTimer = null;
    },
  };
}

export type SyncScheduler = ReturnType<typeof createSyncScheduler>;
