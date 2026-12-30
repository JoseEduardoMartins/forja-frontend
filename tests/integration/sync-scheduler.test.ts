import { createSyncEngine } from '../../src/data/sync/engine';
import { createSyncScheduler, LOCAL_CHANGE_DELAY_MS } from '../../src/data/sync/scheduler';
import { SYNC_TABLES } from '../../src/data/sync/tables';
import { SyncTransportError, type SyncTransport } from '../../src/data/sync/transport';
import { fakeTimers } from '../support/fake-timers';
import { createLocalDb } from '../support/local-db';

// O sincronizador de verdade sobre um SQLite real; só o servidor e o relógio são simulados.
// Cada ciclo começa recebendo a primeira tabela: é por ela que os ciclos são contados.
const FIRST = SYNC_TABLES[0]!.name;

function setup(failing = false) {
  const timers = fakeTimers();
  const calls: string[] = [];
  const state = { failing };
  const transport: SyncTransport = {
    async push() {
      return [];
    },
    async pull(table) {
      if (table === FIRST) {
        calls.push('sync');
        if (state.failing) throw new SyncTransportError('network', 'sem conexão');
      }
      return { rows: [], has_more: false, next: null };
    },
  };
  const engine = createSyncEngine({ db: createLocalDb().db, transport, clock: timers.now });
  const scheduler = createSyncScheduler(engine, timers);
  return { timers, calls, state, engine, scheduler };
}

describe('gatilhos de sincronização', () => {
  it('SIN-20: sincroniza ao abrir o app', async () => {
    const t = setup();
    await t.scheduler.onOpen();
    expect(t.calls).toEqual(['sync']);
  });

  it('SIN-20: sincroniza ao voltar para o primeiro plano, não ao sair dele', async () => {
    const t = setup();
    await t.scheduler.onForeground(false);
    expect(t.calls).toEqual([]);
    await t.scheduler.onForeground(true);
    expect(t.calls).toEqual(['sync']);
  });

  it('SIN-20: sincroniza quando a conexão volta, e não enquanto está sem rede', async () => {
    const t = setup();
    await t.scheduler.onConnectivity(false);
    await t.scheduler.onOpen();
    t.scheduler.onLocalChange();
    await t.timers.advance(LOCAL_CHANGE_DELAY_MS);
    expect(t.calls).toEqual([]);
    await t.scheduler.onConnectivity(true);
    expect(t.calls).toEqual(['sync']);
  });

  it('SIN-20: a volta da internet sincroniza mesmo durante a espera crescente', async () => {
    const t = setup(true);
    await t.scheduler.onOpen();
    await t.scheduler.onConnectivity(false);
    t.state.failing = false;
    expect(await t.scheduler.onConnectivity(true)).toEqual({ status: 'synced' });
    expect(t.calls).toEqual(['sync', 'sync']);
  });

  it('SIN-20: poucos segundos depois de uma alteração, juntando as gravações seguidas', async () => {
    const t = setup();
    t.scheduler.onLocalChange();
    await t.timers.advance(LOCAL_CHANGE_DELAY_MS - 1);
    t.scheduler.onLocalChange();
    await t.timers.advance(LOCAL_CHANGE_DELAY_MS - 1);
    expect(t.calls).toEqual([]);
    await t.timers.advance(1);
    expect(t.calls).toEqual(['sync']);
  });

  it('SIN-20: "Sincronizar agora" passa na frente da espera crescente', async () => {
    const t = setup(true);
    await t.scheduler.onOpen();
    expect(await t.scheduler.onOpen()).toMatchObject({ status: 'waiting' });
    expect(t.calls).toEqual(['sync']);
    t.state.failing = false;
    expect(await t.scheduler.manual()).toEqual({ status: 'synced' });
    expect(t.calls).toEqual(['sync', 'sync']);
  });

  it('SIN-16: depois de uma falha de rede, tenta sozinho quando a espera acaba', async () => {
    const t = setup(true);
    await t.scheduler.onOpen();
    await t.timers.advance(1_999);
    expect(t.calls).toHaveLength(1);
    t.state.failing = false;
    await t.timers.advance(1);
    expect(t.calls).toHaveLength(2);
    expect(t.engine.getState().problem).toBeNull();
    expect(t.timers.pending()).toBe(0);
  });

  it('SIN-20: nada roda em segundo plano: os temporizadores param', async () => {
    const t = setup(true);
    await t.scheduler.onOpen();
    t.scheduler.onLocalChange();
    await t.scheduler.onForeground(false);
    expect(t.timers.pending()).toBe(0);
    await t.timers.advance(10 * 60_000);
    expect(t.calls).toHaveLength(1);
  });

  it('SIN-20: depois de encerrado, nenhum gatilho sincroniza', async () => {
    const t = setup();
    t.scheduler.dispose();
    await t.scheduler.onOpen();
    t.scheduler.onLocalChange();
    await t.timers.advance(LOCAL_CHANGE_DELAY_MS);
    expect(t.calls).toEqual([]);
  });
});
