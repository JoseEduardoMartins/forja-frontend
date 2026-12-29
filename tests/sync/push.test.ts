import { outboxCount } from '../../src/data/sync/outbox';
import { SyncTransportError, type SyncTransport } from '../../src/data/sync/transport';
import { localSupabase } from '../support/supabase-local';
import { createAccount, openSyncDevice } from '../support/sync-device';

const supabase = localSupabase();

/** Deixa o servidor gravar e perde a resposta, como uma conexão que cai na volta. */
const loseResponses =
  (state: { lose: boolean }) =>
  (base: SyncTransport): SyncTransport => ({
    ...base,
    async push(mutations) {
      const results = await base.push(mutations);
      if (state.lose) throw new SyncTransportError('network', 'a resposta não chegou');
      return results;
    },
  });

describe('envio para o Supabase local', () => {
  it('SIN-02: reenviar o mesmo item volta como duplicate e não duplica', async () => {
    const account = await createAccount(supabase);
    const phone = await openSyncDevice(supabase, account);
    phone.measurements.add({ weightKg: 80, measuredAt: '2027-03-01T08:00:00Z' });
    const [item] = phone.db.query.syncOutbox.findMany().sync();
    const mutation = {
      mutation_id: item!.mutationId,
      table_name: item!.tableName,
      operation: item!.operation,
      payload: item!.payload,
    };
    const { data: first } = await phone.client.rpc('sync_push', { mutations: [mutation] });
    const { data: again } = await phone.client.rpc('sync_push', { mutations: [mutation] });
    expect(first).toEqual([{ mutation_id: mutation.mutation_id, status: 'applied' }]);
    expect(again).toEqual([{ mutation_id: mutation.mutation_id, status: 'duplicate' }]);

    expect(await phone.sync()).toEqual({ status: 'synced' });
    expect(outboxCount(phone.db)).toBe(0);
    const tablet = await openSyncDevice(supabase, account);
    await tablet.sync();
    expect(tablet.measurements.list()).toHaveLength(1);
  });

  it('SIN-03: servidor gravou e a resposta se perdeu: nada se perde nem duplica', async () => {
    const account = await createAccount(supabase);
    const network = { lose: true };
    const phone = await openSyncDevice(supabase, account, { wrap: loseResponses(network) });
    phone.measurements.add({ weightKg: 80, measuredAt: '2027-03-01T08:00:00Z' });
    phone.environments.create({ name: 'Casa', type: 'home' });

    expect(await phone.sync()).toEqual({ status: 'failed', problem: 'network' });
    expect(outboxCount(phone.db)).toBe(2);

    network.lose = false;
    expect(await phone.sync()).toEqual({ status: 'synced' });
    expect(outboxCount(phone.db)).toBe(0);
    const tablet = await openSyncDevice(supabase, account);
    await tablet.sync();
    expect(tablet.measurements.list()).toHaveLength(1);
    expect(tablet.environments.list().map((e) => e.name)).toEqual(['Casa']);
  });

  it('SIN-04: item recusado pelo servidor fica bloqueado; o que depende dele espera; o resto chega', async () => {
    const account = await createAccount(supabase);
    const phone = await openSyncDevice(supabase, account);
    // Um ambiente que só o servidor recusa (tipo fora da lista), gravado sem passar pelo repositório.
    const envId = crypto.randomUUID();
    phone.raw('training_environments', {
      id: envId,
      name: 'Garagem',
      type: 'garage',
      space: 'normal',
      allows_impact: true,
      is_default: false,
      created_at: '2027-03-10T12:00:00Z',
      deleted_at: null,
    });
    phone.environments.setEquipment(envId, [
      { equipmentId: 'd4e70084-e7f7-5b1a-bb56-42fcf812183c' },
    ]);
    phone.profile.save({ name: 'Ana' });

    expect(await phone.sync()).toEqual({ status: 'synced' });
    expect(phone.engine.getState()).toMatchObject({ blocked: 1, pending: 1 });
    const [blocked] = phone.db.query.syncOutbox
      .findMany({ where: (o, { eq }) => eq(o.status, 'blocked') })
      .sync();
    expect(blocked).toMatchObject({
      tableName: 'training_environments',
      lastError: expect.stringContaining('23514'),
    });

    const tablet = await openSyncDevice(supabase, account);
    await tablet.sync();
    expect(tablet.profile.get()?.name).toBe('Ana');
    expect(tablet.environments.list()).toEqual([]);
  });

  it('SIN-15: interrompido no meio, o próximo envio continua de onde parou', async () => {
    const account = await createAccount(supabase);
    const network = { lose: false };
    let calls = 0;
    const phone = await openSyncDevice(supabase, account, {
      wrap: (base) => ({
        ...base,
        async push(mutations) {
          calls += 1;
          if (calls === 2) throw new SyncTransportError('network', 'o app fechou');
          return loseResponses(network)(base).push(mutations);
        },
      }),
    });
    for (let i = 0; i < 150; i += 1) {
      phone.measurements.add({
        weightKg: 60 + i / 10,
        measuredAt: new Date(Date.UTC(2027, 0, 1, 0, i)).toISOString(),
      });
    }
    expect(await phone.sync()).toEqual({ status: 'failed', problem: 'network' });
    expect(outboxCount(phone.db)).toBe(50);
    expect(await phone.sync()).toEqual({ status: 'synced' });
    const tablet = await openSyncDevice(supabase, account);
    await tablet.sync();
    expect(tablet.measurements.list()).toHaveLength(150);
  });
});
