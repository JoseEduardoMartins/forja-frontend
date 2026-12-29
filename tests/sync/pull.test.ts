import { eq } from 'drizzle-orm';

import { equipment } from '../../src/data/local/schema';
import { pullAll } from '../../src/data/sync/pull';
import {
  createSupabaseTransport,
  SyncTransportError,
  type SyncTransport,
} from '../../src/data/sync/transport';
import { localAdminSql, localSupabase } from '../support/supabase-local';
import { createAccount, openSyncDevice } from '../support/sync-device';

const supabase = localSupabase();

describe('recebimento do Supabase local', () => {
  it('SIN-06: linhas com o mesmo updated_at não são puladas entre páginas', async () => {
    const account = await createAccount(supabase);
    const phone = await openSyncDevice(supabase, account);
    // Um lote só: o servidor grava as 7 medidas na mesma transação, com o mesmo updated_at.
    for (let day = 1; day <= 7; day += 1) {
      phone.measurements.add({ weightKg: 70 + day, measuredAt: `2027-03-0${day}T08:00:00Z` });
    }
    await phone.sync();
    const { data } = await phone.client.rpc('sync_pull', {
      table_name: 'body_measurements',
      page_size: 500,
    });
    const stamps = new Set(
      (data as { rows: { updated_at: string }[] }).rows.map((row) => row.updated_at),
    );
    expect(stamps.size).toBe(1);

    const tablet = await openSyncDevice(supabase, account, { pageSize: 2 });
    expect(await tablet.sync()).toEqual({ status: 'synced' });
    expect(tablet.measurements.list()).toHaveLength(7);
  });

  it('SIN-05: interrupção entre páginas retoma sem perder nem repetir linhas', async () => {
    const account = await createAccount(supabase);
    const phone = await openSyncDevice(supabase, account);
    for (let day = 1; day <= 7; day += 1) {
      phone.measurements.add({ weightKg: 70 + day, measuredAt: `2027-03-0${day}T08:00:00Z` });
    }
    await phone.sync();

    let pages = 0;
    const tablet = await openSyncDevice(supabase, account, {
      pageSize: 2,
      wrap: (base): SyncTransport => ({
        ...base,
        async pull(table, after, pageSize) {
          if (table === 'body_measurements' && ++pages === 3)
            throw new SyncTransportError('network', 'caiu');
          return base.pull(table, after, pageSize);
        },
      }),
    });
    expect(await tablet.sync()).toEqual({ status: 'failed', problem: 'network' });
    expect(tablet.measurements.list()).toHaveLength(4);
    expect(await tablet.sync()).toEqual({ status: 'synced' });
    expect(tablet.measurements.list().map((m) => m.weightKg)).toEqual([77, 76, 75, 74, 73, 72, 71]);
  });

  it('SIN-17: um ciclo novo recebe de novo os últimos 5 min sem duplicar nem mudar nada', async () => {
    const account = await createAccount(supabase);
    const phone = await openSyncDevice(supabase, account);
    phone.environments.create({ name: 'Casa', type: 'home', isDefault: true });
    await phone.sync();
    const tablet = await openSyncDevice(supabase, account);
    await tablet.sync();
    const before = tablet.environments.list();
    const transport = createSupabaseTransport(tablet.client);
    const again = await pullAll(tablet.db, transport);
    expect(again.applied).toBeGreaterThan(0);
    expect(tablet.environments.list()).toEqual(before);
  });

  it('SIN-07: o recebimento não apaga uma edição local que ainda não foi enviada', async () => {
    const account = await createAccount(supabase);
    const phone = await openSyncDevice(supabase, account);
    const tablet = await openSyncDevice(supabase, account);
    phone.profile.save({ name: 'Do celular' });
    await phone.sync();

    tablet.profile.save({ name: 'Do tablet' });
    await pullAll(tablet.db, createSupabaseTransport(tablet.client));
    expect(tablet.profile.get()?.name).toBe('Do tablet');

    // Vale a última alteração recebida pelo servidor: a do tablet.
    await tablet.sync();
    await phone.sync();
    expect(phone.profile.get()?.name).toBe('Do tablet');
  });

  it('SIN-25: uma versão nova do catálogo global chega pela sincronização', async () => {
    const account = await createAccount(supabase);
    const phone = await openSyncDevice(supabase, account);
    await phone.sync();
    const mat = phone.db.select().from(equipment).where(eq(equipment.slug, 'mat')).get()!;
    try {
      localAdminSql(
        `update public.equipment set name = 'Colchonete (novo nome)' where slug = 'mat'`,
      );
      await phone.sync();
      expect(phone.db.select().from(equipment).where(eq(equipment.id, mat.id)).get()?.name).toBe(
        'Colchonete (novo nome)',
      );
    } finally {
      localAdminSql(
        `update public.equipment set name = ${`'${mat.name.replace(/'/g, "''")}'`} where slug = 'mat'`,
      );
    }
  });
});
