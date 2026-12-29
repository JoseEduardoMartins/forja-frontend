import { eq } from 'drizzle-orm';

import { write } from '../../src/data/local/context';
import { syncCursors, trainingEnvironments } from '../../src/data/local/schema';
import { createEnvironmentsRepository } from '../../src/data/repositories/environments';
import { createProfileRepository } from '../../src/data/repositories/profile';
import { createSyncEngine } from '../../src/data/sync/engine';
import { outboxCount, pendingItems, upsertRow } from '../../src/data/sync/outbox';
import { applyPage, lookback, pullAll } from '../../src/data/sync/pull';
import { sendableItems } from '../../src/data/sync/push';
import { SyncTransportError, type PullPage } from '../../src/data/sync/transport';
import { buildLocalContext, equipmentId, USER_ID } from '../builders/local-context';
import { applyAll, emptyPage, scriptedTransport } from '../support/scripted-transport';

const ENV_ID = '0e0e0e0e-0000-4000-8000-000000000001';
const serverEnvironment = (overrides: Record<string, unknown> = {}) => ({
  id: ENV_ID,
  user_id: USER_ID,
  name: 'Academia do prédio',
  type: 'condo',
  space: 'normal',
  allows_impact: true,
  is_default: false,
  created_at: '2027-03-01T10:00:00.000000+00:00',
  updated_at: '2027-03-01T10:00:00.123456+00:00',
  deleted_at: null,
  ...overrides,
});
const onlyEnvironments =
  (page: PullPage) =>
  (table: string): PullPage =>
    table === 'training_environments' ? page : emptyPage;

function setup(handlers: Parameters<typeof scriptedTransport>[0] = {}) {
  const local = buildLocalContext();
  const server = scriptedTransport(handlers);
  let now = Date.UTC(2027, 2, 10, 12);
  const clock = { now: () => now, advance: (ms: number) => (now += ms) };
  const engine = createSyncEngine({ db: local.db, transport: server.transport, clock: clock.now });
  return { ...local, server, clock, engine };
}

describe('envio', () => {
  it('SIN-15: falha de rede deixa tudo na fila; só sai o que o servidor confirmou', async () => {
    const t = setup({
      push: () => {
        throw new SyncTransportError('network', 'sem conexão');
      },
    });
    createProfileRepository(t.ctx).save({ name: 'Ana' });
    expect(await t.engine.sync()).toEqual({ status: 'failed', problem: 'network' });
    expect(outboxCount(t.db)).toBe(1);

    t.server.handlers.push = applyAll;
    expect(await t.engine.sync({ force: true })).toEqual({ status: 'synced' });
    expect(outboxCount(t.db)).toBe(0);
  });

  it('SIN-04: item recusado fica bloqueado e segura a mesma linha e as que apontam para ela', async () => {
    const t = setup();
    const envs = createEnvironmentsRepository(t.ctx);
    const home = envs.create({ name: 'Casa', type: 'home' });
    createProfileRepository(t.ctx).save({ name: 'Ana' });
    t.server.handlers.push = (mutations) =>
      mutations.map((m) =>
        m.table_name === 'training_environments'
          ? {
              mutation_id: m.mutation_id,
              status: 'rejected',
              code: '23514',
              message: 'regra violada',
            }
          : { mutation_id: m.mutation_id, status: 'applied' },
      );
    expect(await t.engine.sync()).toEqual({ status: 'synced' });
    expect(t.engine.getState()).toMatchObject({ blocked: 1, pending: 0 });
    expect(pendingItems(t.db)).toEqual([]);

    // Depois do bloqueio: o equipamento e a edição do mesmo ambiente esperam; o perfil segue.
    envs.setEquipment(home.id, [{ equipmentId: equipmentId('mat') }]);
    envs.update(home.id, { name: 'Casa nova' });
    createProfileRepository(t.ctx).save({ name: 'Ana Maria' });
    expect(sendableItems(t.db).map((item) => item.tableName)).toEqual(['profiles']);
    await t.engine.sync();
    expect(t.server.pushes.at(-1)!.map((m) => m.table_name)).toEqual(['profiles']);
    expect(t.engine.getState()).toMatchObject({ blocked: 1, pending: 2 });
  });

  it('SIN-04: o bloqueio guarda o motivo e conta a tentativa', async () => {
    const t = setup({
      push: (mutations) =>
        mutations.map((m) => ({
          mutation_id: m.mutation_id,
          status: 'rejected',
          code: '23514',
          message: 'peso',
        })),
    });
    createProfileRepository(t.ctx).save({ name: 'Ana' });
    await t.engine.sync();
    const [item] = t.db.query.syncOutbox.findMany().sync();
    expect(item).toMatchObject({ status: 'blocked', attempts: 1, lastError: '23514: peso' });
  });

  it('SIN-08: envio que perde para uma exclusão (superseded) marca a linha como excluída aqui', async () => {
    const t = setup({
      push: (mutations) =>
        mutations.map((m) => ({ mutation_id: m.mutation_id, status: 'superseded' })),
    });
    const home = createEnvironmentsRepository(t.ctx).create({ name: 'Casa', type: 'home' });
    await t.engine.sync();
    expect(outboxCount(t.db)).toBe(0);
    expect(createEnvironmentsRepository(t.ctx).get(home.id)).toBeNull();
  });

  it('SIN-08: depois de um superseded, a tabela é recebida do início para trazer a exclusão do servidor', async () => {
    const t = setup({
      push: (mutations) =>
        mutations.map((m) => ({ mutation_id: m.mutation_id, status: 'superseded' })),
    });
    const repo = createEnvironmentsRepository(t.ctx);
    const home = repo.create({ name: 'Casa', type: 'home' });
    t.db
      .insert(syncCursors)
      .values({
        tableName: 'training_environments',
        afterUpdatedAt: '2027-03-09T00:00:00Z',
        afterKey: [home.id],
      })
      .run();
    await t.engine.sync();
    const asked = t.server.pulls
      .filter((call) => call.table === 'training_environments')
      .map((call) => call.after);
    expect(asked).toEqual([null]);
  });

  it('SIN-16: falha de rede espera 2 s, 4 s…; o botão passa na frente; sucesso zera a espera', async () => {
    const t = setup({
      push: () => {
        throw new SyncTransportError('network', 'sem conexão');
      },
    });
    createProfileRepository(t.ctx).save({ name: 'Ana' });
    const start = t.clock.now();
    await t.engine.sync();
    expect(t.engine.getState()).toMatchObject({ failures: 1, retryAt: start + 2_000 });
    expect(await t.engine.sync()).toEqual({ status: 'waiting', retryAt: start + 2_000 });
    expect(t.server.pushes).toHaveLength(1);

    t.clock.advance(2_000);
    await t.engine.sync();
    expect(t.engine.getState()).toMatchObject({ failures: 2, retryAt: start + 2_000 + 4_000 });

    t.server.handlers.push = applyAll;
    expect(await t.engine.sync({ force: true })).toEqual({ status: 'synced' });
    expect(t.engine.getState()).toMatchObject({ failures: 0, retryAt: null, problem: null });
  });

  it('SIN-16: `retry` do servidor também espera, sem bloquear o item', async () => {
    const t = setup({
      push: (mutations) =>
        mutations.map((m) => ({ mutation_id: m.mutation_id, status: 'retry', code: '40001' })),
    });
    createProfileRepository(t.ctx).save({ name: 'Ana' });
    expect(await t.engine.sync()).toEqual({ status: 'failed', problem: 'network' });
    expect(t.engine.getState()).toMatchObject({ pending: 1, blocked: 0, failures: 1 });
  });

  it('SIN-28: sessão recusada para a sincronização sem contar falha nem mexer na fila', async () => {
    const t = setup({
      push: () => {
        throw new SyncTransportError('unauthorized', 'JWT expired');
      },
    });
    createProfileRepository(t.ctx).save({ name: 'Ana' });
    expect(await t.engine.sync()).toEqual({ status: 'failed', problem: 'unauthorized' });
    expect(t.engine.getState()).toMatchObject({
      pending: 1,
      failures: 0,
      retryAt: null,
      problem: 'unauthorized',
    });
  });

  it('SIN-02: duas chamadas ao mesmo tempo viram uma sincronização só', async () => {
    const t = setup();
    createProfileRepository(t.ctx).save({ name: 'Ana' });
    const [a, b] = await Promise.all([t.engine.sync(), t.engine.sync()]);
    expect(a).toEqual(b);
    expect(t.server.pushes).toHaveLength(1);
  });

  it('SIN-15: envia em lotes de 100, na ordem de gravação', async () => {
    const t = setup();
    for (let i = 0; i < 230; i += 1) createProfileRepository(t.ctx).save({ name: `Ana ${i}` });
    await t.engine.sync();
    expect(t.server.pushes.map((batch) => batch.length)).toEqual([100, 100, 30]);
    expect(t.server.pushes.flat().map((m) => m.payload.name)).toEqual(
      Array.from({ length: 230 }, (_, i) => `Ana ${i}`),
    );
  });
});

describe('recebimento', () => {
  it('SIN-18: página e cursor entram juntos; uma linha com defeito desfaz a página inteira', () => {
    const t = setup();
    const good = serverEnvironment();
    const broken = { id: '0e0e0e0e-0000-4000-8000-000000000002' };
    expect(() =>
      applyPage(t.db, 'training_environments', [good, broken], {
        updated_at: good.updated_at,
        key: [ENV_ID],
      }),
    ).toThrow('sem a coluna');
    expect(t.db.select().from(trainingEnvironments).all()).toEqual([]);
    expect(t.db.select().from(syncCursors).all()).toEqual([]);
  });

  it('SIN-05: interrupção entre páginas: a página aplicada fica, e o próximo ciclo segue do cursor', async () => {
    const second = serverEnvironment({
      id: '0e0e0e0e-0000-4000-8000-000000000002',
      updated_at: '2027-03-01T10:00:01.000000+00:00',
    });
    const first = serverEnvironment();
    const t = setup({
      pull: (table, after) => {
        if (table !== 'training_environments') return emptyPage;
        if (after === null)
          return {
            rows: [first],
            has_more: true,
            next: { updated_at: first.updated_at, key: [first.id] },
          };
        throw new SyncTransportError('network', 'caiu');
      },
    });
    expect(await t.engine.sync()).toEqual({ status: 'failed', problem: 'network' });
    expect(
      createEnvironmentsRepository(t.ctx)
        .list()
        .map((e) => e.id),
    ).toEqual([first.id]);

    t.server.handlers.pull = (table, after) => {
      if (table !== 'training_environments') return emptyPage;
      expect(after).toEqual(lookback({ updated_at: first.updated_at, key: [first.id] }));
      return {
        rows: [first, second],
        has_more: false,
        next: { updated_at: second.updated_at, key: [second.id] },
      };
    };
    expect(await t.engine.sync({ force: true })).toEqual({ status: 'synced' });
    expect(createEnvironmentsRepository(t.ctx).list()).toHaveLength(2);
  });

  it('SIN-17: cada ciclo volta 5 min no cursor, e reaplicar a mesma linha não muda nada', async () => {
    const row = serverEnvironment();
    const t = setup({
      pull: onlyEnvironments({
        rows: [row],
        has_more: false,
        next: { updated_at: row.updated_at, key: [row.id] },
      }),
    });
    await t.engine.sync();
    const once = t.db.select().from(trainingEnvironments).all();
    await t.engine.sync();
    expect(t.db.select().from(trainingEnvironments).all()).toEqual(once);
    const asked = t.server.pulls
      .filter((call) => call.table === 'training_environments')
      .map((call) => call.after);
    expect(asked).toEqual([null, { updated_at: '2027-03-01T09:55:00.122Z', key: [ENV_ID] }]);
  });

  it('SIN-17: o recuo cobre os microssegundos do servidor', () => {
    const back = lookback({ updated_at: '2027-03-01T10:00:00.999999+00:00', key: ['x'] });
    expect(Date.parse(back.updated_at)).toBeLessThanOrEqual(Date.parse('2027-03-01T09:55:00.999Z'));
    expect(back.key).toEqual(['x']);
  });

  it('SIN-07: linha com envio na fila não é sobrescrita pelo recebimento', async () => {
    const t = setup();
    const repo = createEnvironmentsRepository(t.ctx);
    write(t.ctx, (tx) =>
      upsertRow(tx, t.ctx, 'training_environments', {
        id: ENV_ID,
        userId: USER_ID,
        name: 'Minha versão',
        type: 'home',
        space: 'normal',
        allowsImpact: true,
        isDefault: false,
        createdAt: '2027-03-10T12:00:00.000Z',
        updatedAt: '2027-03-10T12:00:00.000Z',
        deletedAt: null,
      }),
    );
    await pullAll(
      t.db,
      scriptedTransport({
        pull: onlyEnvironments({ rows: [serverEnvironment()], has_more: false, next: null }),
      }).transport,
    );
    expect(repo.get(ENV_ID)?.name).toBe('Minha versão');
  });

  it('SIN-25: atualização do catálogo global que chega pelo recebimento é aplicada', async () => {
    const mat = equipmentId('mat');
    const t = setup({
      pull: (table) =>
        table === 'equipment'
          ? {
              rows: [
                {
                  id: mat,
                  slug: 'mat',
                  name: 'Colchonete grosso',
                  category: 'floor',
                  is_improvised: false,
                  default_load_step_kg: null,
                  created_at: '2027-01-01T00:00:00+00:00',
                  updated_at: '2027-03-01T00:00:00+00:00',
                  deleted_at: null,
                },
              ],
              has_more: false,
              next: { updated_at: '2027-03-01T00:00:00+00:00', key: [mat] },
            }
          : emptyPage,
    });
    await t.engine.sync();
    expect(t.db.query.equipment.findFirst({ where: (e) => eq(e.id, mat) }).sync()?.name).toBe(
      'Colchonete grosso',
    );
  });
});
