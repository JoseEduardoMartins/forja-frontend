import { randomUUID } from 'node:crypto';

import { and, eq, isNull } from 'drizzle-orm';

import { sessionSets, workoutPlans, workoutSessions } from '../../src/data/local/schema';
import { localAdminSql, localSupabase } from '../support/supabase-local';
import {
  createAccount,
  openSyncDevice,
  userSnapshot,
  type SyncDevice,
} from '../support/sync-device';

const supabase = localSupabase();
const MAT = 'd4e70084-e7f7-5b1a-bb56-42fcf812183c';

async function twoDevices() {
  const account = await createAccount(supabase);
  return {
    phone: await openSyncDevice(supabase, account),
    tablet: await openSyncDevice(supabase, account),
  };
}

/** Sincroniza os dois até tudo ter ido e voltado. */
async function settle(...devices: SyncDevice[]) {
  for (let round = 0; round < 2; round += 1) {
    for (const device of devices) expect(await device.sync()).toEqual({ status: 'synced' });
  }
}

const session = (id: string, overrides: Record<string, unknown> = {}) => ({
  id,
  workout_id: null,
  environment_id: null,
  environment_snapshot: null,
  workout_name_snapshot: 'Treino A',
  status: 'in_progress',
  started_at: '2027-03-10T10:00:00Z',
  finished_at: null,
  notes: null,
  created_at: '2027-03-10T10:00:00Z',
  deleted_at: null,
  ...overrides,
});

describe('conflitos entre dois aparelhos', () => {
  it('SIN-08: exclusão vence a edição feita no outro aparelho', async () => {
    const { phone, tablet } = await twoDevices();
    const home = phone.environments.create({ name: 'Casa', type: 'home' });
    await settle(phone, tablet);

    phone.environments.remove(home.id);
    tablet.environments.update(home.id, { name: 'Casa da praia' });
    await phone.sync();
    await tablet.sync();

    expect(tablet.environments.get(home.id)).toBeNull();
    await settle(phone, tablet);
    expect(phone.environments.list()).toEqual([]);
    expect(userSnapshot(tablet)).toEqual(userSnapshot(phone));
  });

  it('SIN-08: exclusão antiga (fora da janela de 5 min) também chega a quem editou', async () => {
    const { phone, tablet } = await twoDevices();
    const home = phone.environments.create({ name: 'Casa', type: 'home' });
    await settle(phone, tablet);
    phone.environments.remove(home.id);
    await phone.sync();
    // A exclusão aconteceu há 1 hora: o recuo de 5 min do tablet não a alcança.
    localAdminSql(
      `set session_replication_role = replica; update public.training_environments set updated_at = now() - interval '1 hour', deleted_at = now() - interval '1 hour' where id = '${home.id}'`,
    );
    const serverDeletedAt = localAdminSql(
      `select to_jsonb(deleted_at) #>> '{}' from public.training_environments where id = '${home.id}'`,
    );

    tablet.environments.update(home.id, { name: 'Casa da praia' });
    expect(await tablet.sync()).toEqual({ status: 'synced' });
    const row = tablet.db.query.trainingEnvironments
      .findFirst({ where: (e) => eq(e.id, home.id) })
      .sync();
    expect(row?.deletedAt).toBe(serverDeletedAt);
    expect(row?.name).toBe('Casa');
  });

  it('SIN-09: sessão concluída em um aparelho não volta para em andamento pelo outro', async () => {
    const { phone, tablet } = await twoDevices();
    const id = randomUUID();
    phone.raw('workout_sessions', session(id));
    await settle(phone, tablet);

    phone.raw(
      'workout_sessions',
      session(id, { status: 'completed', finished_at: '2027-03-10T11:00:00Z' }),
    );
    await phone.sync();
    // O tablet ainda acha que está em andamento e anota algo.
    tablet.raw('workout_sessions', session(id, { notes: 'Joelho bem' }));
    await settle(tablet, phone);

    for (const device of [phone, tablet]) {
      const row = device.db.select().from(workoutSessions).where(eq(workoutSessions.id, id)).get();
      expect(row).toMatchObject({ status: 'completed', notes: 'Joelho bem' });
      expect(row?.finishedAt).not.toBeNull();
    }
  });

  it('SIN-10: séries registradas nos dois aparelhos ficam todas', async () => {
    const { phone, tablet } = await twoDevices();
    const sessionId = randomUUID();
    const exerciseRow = randomUUID();
    phone.raw('workout_sessions', session(sessionId));
    phone.raw('session_exercises', {
      id: exerciseRow,
      session_id: sessionId,
      exercise_id: phone.db.query.exercises.findFirst().sync()!.id,
      workout_exercise_id: null,
      exercise_name_snapshot: 'Flexão',
      position: 1,
      prescription_snapshot: { sets: 3 },
      effort: null,
      had_pain: false,
      created_at: '2027-03-10T10:00:00Z',
      deleted_at: null,
    });
    await settle(phone, tablet);

    const set = (n: number) => ({
      id: randomUUID(),
      session_exercise_id: exerciseRow,
      set_number: n,
      is_warmup: false,
      reps: 10,
      duration_s: null,
      load_kg: null,
      completed_at: '2027-03-10T10:10:00Z',
      created_at: '2027-03-10T10:10:00Z',
      deleted_at: null,
    });
    phone.raw('session_sets', set(1));
    tablet.raw('session_sets', set(1));
    await settle(phone, tablet);
    for (const device of [phone, tablet]) {
      expect(
        device.db
          .select()
          .from(sessionSets)
          .where(eq(sessionSets.sessionExerciseId, exerciseRow))
          .all(),
      ).toHaveLength(2);
    }
  });

  it('SIN-11: dois planos ativos: o último recebido fica ativo e o outro é arquivado, sem sumir', async () => {
    const { phone, tablet } = await twoDevices();
    const plan = (id: string, name: string) => ({
      id,
      name,
      status: 'active',
      source: 'manual',
      seed: null,
      generator_version: null,
      generation_input: null,
      created_at: '2027-03-10T10:00:00Z',
      deleted_at: null,
    });
    const first = randomUUID();
    const second = randomUUID();
    phone.raw('workout_plans', plan(first, 'Plano do celular'));
    tablet.raw('workout_plans', plan(second, 'Plano do tablet'));
    await phone.sync();
    await tablet.sync();
    await settle(phone, tablet);

    for (const device of [phone, tablet]) {
      const plans = device.db
        .select()
        .from(workoutPlans)
        .where(isNull(workoutPlans.deletedAt))
        .all();
      expect(Object.fromEntries(plans.map((p) => [p.id, p.status]))).toEqual({
        [first]: 'archived',
        [second]: 'active',
      });
    }
  });

  it('AMB-08: cada aparelho escolhe um padrão diferente: no fim há um só, o último recebido', async () => {
    const { phone, tablet } = await twoDevices();
    const home = phone.environments.create({ name: 'Casa', type: 'home' });
    const gym = phone.environments.create({ name: 'Academia', type: 'gym' });
    await settle(phone, tablet);

    phone.environments.setDefault(home.id);
    tablet.environments.setDefault(gym.id);
    await phone.sync();
    await tablet.sync();
    await settle(phone, tablet);
    expect(phone.environments.getDefault()?.id).toBe(gym.id);
    expect(tablet.environments.getDefault()?.id).toBe(gym.id);
    expect(phone.environments.list().filter((e) => e.isDefault)).toHaveLength(1);
  });

  it('AMB-17: equipamento desmarcado em um aparelho e marcado de novo no outro volta a valer', async () => {
    const { phone, tablet } = await twoDevices();
    const home = phone.environments.create({
      name: 'Casa',
      type: 'home',
      equipment: [{ equipmentId: MAT }],
    });
    await settle(phone, tablet);

    phone.environments.setEquipment(home.id, []);
    await settle(phone, tablet);
    expect(tablet.environments.equipmentOf(home.id)).toEqual([]);

    tablet.environments.setEquipment(home.id, [{ equipmentId: MAT }]);
    await settle(tablet, phone);
    expect(phone.environments.equipmentOf(home.id).map((e) => e.equipmentId)).toEqual([MAT]);
    expect(
      phone.db.query.environmentEquipment
        .findMany({ where: (e) => and(eq(e.environmentId, home.id), isNull(e.deletedAt)) })
        .sync(),
    ).toHaveLength(1);
  });
});
