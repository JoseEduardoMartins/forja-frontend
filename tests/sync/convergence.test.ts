import * as fc from 'fast-check';

import catalog from '../../src/data/local/catalog.json';
import { localSupabase } from '../support/supabase-local';
import {
  createAccount,
  openSyncDevice,
  userSnapshot,
  type SyncDevice,
} from '../support/sync-device';

const supabase = localSupabase();
// Equipamentos sem objeto improvisado (que pediria confirmação de segurança).
const EQUIPMENT = catalog.equipment
  .filter((e) => !e.isImprovised)
  .slice(0, 4)
  .map((e) => e.id);
// 25 casos por PR (decisão 34); a execução noturna pode pedir mais.
const RUNS = Number(process.env.SYNC_CONVERGENCE_RUNS ?? 25);

const device = fc.constantFrom(0, 1);
const command = fc.oneof(
  fc.record({ kind: fc.constant('createEnv' as const), device, isDefault: fc.boolean() }),
  fc.record({
    kind: fc.constant('renameEnv' as const),
    device,
    pick: fc.nat(),
    name: fc.constantFrom('Casa', 'Praça', 'Prédio'),
  }),
  fc.record({ kind: fc.constant('removeEnv' as const), device, pick: fc.nat() }),
  fc.record({ kind: fc.constant('setDefault' as const), device, pick: fc.nat() }),
  fc.record({
    kind: fc.constant('setEquipment' as const),
    device,
    pick: fc.nat(),
    items: fc.subarray(EQUIPMENT),
  }),
  fc.record({
    kind: fc.constant('profile' as const),
    device,
    name: fc.constantFrom('Ana', 'Bia', 'Carla'),
  }),
  fc.record({
    kind: fc.constant('measure' as const),
    device,
    kg: fc.integer({ min: 50, max: 120 }),
    day: fc.integer({ min: 1, max: 28 }),
  }),
  fc.record({ kind: fc.constant('sync' as const), device }),
);
type Command = typeof command extends fc.Arbitrary<infer T> ? T : never;

async function run(devices: SyncDevice[], c: Command) {
  const d = devices[c.device]!;
  const envs = d.environments.list();
  const pick = (n: number) => envs[n % envs.length]!.id;
  switch (c.kind) {
    case 'createEnv':
      d.environments.create({ name: 'Novo', type: 'other', isDefault: c.isDefault });
      return;
    case 'renameEnv':
      if (envs.length) d.environments.update(pick(c.pick), { name: c.name });
      return;
    case 'removeEnv':
      if (envs.length) d.environments.remove(pick(c.pick));
      return;
    case 'setDefault':
      if (envs.length) d.environments.setDefault(pick(c.pick));
      return;
    case 'setEquipment':
      if (envs.length)
        d.environments.setEquipment(
          pick(c.pick),
          c.items.map((equipmentId) => ({ equipmentId })),
        );
      return;
    case 'profile':
      d.profile.save({ name: c.name });
      return;
    case 'measure':
      d.measurements.add({
        weightKg: c.kg,
        measuredAt: `2027-02-${String(c.day).padStart(2, '0')}T08:00:00Z`,
      });
      return;
    case 'sync':
      await d.sync();
      return;
  }
}

describe('convergência', () => {
  it(
    'SIN-14: depois de sincronizar, os dois aparelhos ficam com o mesmo estado, sem pendências',
    async () => {
      await fc.assert(
        fc.asyncProperty(fc.array(command, { minLength: 1, maxLength: 12 }), async (commands) => {
          const account = await createAccount(supabase, 'convergencia');
          const devices = [
            await openSyncDevice(supabase, account),
            await openSyncDevice(supabase, account),
          ];
          for (const c of commands) await run(devices, c);
          for (let round = 0; round < 2; round += 1) {
            for (const d of devices) expect(await d.sync()).toEqual({ status: 'synced' });
          }
          for (const d of devices)
            expect(d.engine.getState()).toMatchObject({ pending: 0, blocked: 0 });
          expect(userSnapshot(devices[1]!)).toEqual(userSnapshot(devices[0]!));
          expect(
            devices[0]!.environments.list().filter((e) => e.isDefault).length,
          ).toBeLessThanOrEqual(1);
        }),
        { numRuns: RUNS },
      );
    },
    10 * 60_000,
  );
});
