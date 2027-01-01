import { outboxCount } from '../../src/data/sync/outbox';
import { buildPrescription, exerciseBySlug } from '../builders/domain';
import { equipmentId } from '../builders/local-context';
import { localSupabase } from '../support/supabase-local';
import { createAccount, openSyncDevice, type SyncDevice } from '../support/sync-device';

const supabase = localSupabase();
const BENCH = exerciseBySlug('barbell-bench-press');
const PUSH_UP = exerciseBySlug('push-up');
const SQUAT = exerciseBySlug('bodyweight-squat');

async function settle(...devices: SyncDevice[]) {
  for (let round = 0; round < 2; round += 1) {
    for (const device of devices) expect(await device.sync()).toEqual({ status: 'synced' });
  }
}

/** Plano de dois dias na Academia, com supino e flexão no primeiro, no aparelho dado. */
function planOn(device: SyncDevice) {
  const gym = device.environments.create({
    name: 'Academia',
    type: 'gym',
    isDefault: true,
    equipment: [
      { equipmentId: equipmentId('barbell') },
      { equipmentId: equipmentId('flat-bench') },
    ],
  });
  const plan = device.plans.createManual({ days: 2, environmentId: gym.id });
  const [day, other] = plan.workouts;
  device.plans.addExercise(day!.id, BENCH.id, buildPrescription({ loadKg: 40, loadMode: 'total' }));
  device.plans.addExercise(day!.id, PUSH_UP.id, buildPrescription());
  return { day: day!, other: other! };
}

const values = (reps: number, loadKg: number | null = null) => ({ reps, durationS: null, loadKg });
/** A sessão sem os carimbos de horário, para comparar aparelhos. */
const comparable = (device: SyncDevice, id: string) => {
  const session = device.sessions.get(id)!;
  return {
    ...session,
    updatedAt: undefined,
    exercises: session.exercises.map((e) => ({
      ...e,
      updatedAt: undefined,
      sets: e.sets.map((set) => ({ ...set, updatedAt: undefined })),
    })),
  };
};

describe('sessões no Supabase local', () => {
  it('EXE-10: sessão, cópia da prescrição e do ambiente e séries feitas sem internet chegam iguais no outro aparelho', async () => {
    const account = await createAccount(supabase, 'sessao');
    const phone = await openSyncDevice(supabase, account);
    const tablet = await openSyncDevice(supabase, account);
    const { day } = planOn(phone);
    const session = phone.sessions.start({ workoutId: day.id });
    const bench = session.exercises[0]!.id;
    phone.sessions.recordSet(bench, 1, values(12, 20), { warmup: true });
    phone.sessions.recordSet(bench, 2, values(10, 40));
    phone.sessions.setEffort(bench, 'right', false);
    phone.sessions.finish(session.id);
    expect(await phone.sync()).toEqual({ status: 'synced' });
    expect(outboxCount(phone.db)).toBe(0);
    await tablet.sync();
    expect(comparable(tablet, session.id)).toEqual(comparable(phone, session.id));
    expect(tablet.sessions.lastCompletedWorkoutId()).toBe(day.id);
  });

  it('EXE-14, EXE-08: pulo, prescrição da sessão e "Atualizar o treino" chegam iguais no outro aparelho', async () => {
    const account = await createAccount(supabase, 'atualiza');
    const phone = await openSyncDevice(supabase, account);
    const tablet = await openSyncDevice(supabase, account);
    const { day } = planOn(phone);
    const session = phone.sessions.start({ workoutId: day.id });
    const [bench, pushUp] = session.exercises;
    phone.sessions.recordSet(bench!.id, 1, values(10, 40));
    phone.sessions.updatePrescription(bench!.id, {
      ...bench!.prescription,
      sets: 4,
      targetLoadKg: 42.5,
    });
    phone.sessions.skipExercise(pushUp!.id, true);
    const added = phone.sessions.addExercise(session.id, {
      exerciseId: SQUAT.id,
      prescription: { ...pushUp!.prescription, sets: 2 },
      isUnilateral: false,
    });
    phone.sessionEnd.finish(session.id, [bench!.id, pushUp!.id, added.id]);
    expect(await phone.sync()).toEqual({ status: 'synced' });
    expect(outboxCount(phone.db)).toBe(0);
    await tablet.sync();
    expect(comparable(tablet, session.id)).toEqual(comparable(phone, session.id));
    expect(tablet.sessions.get(session.id)!.exercises[1]!.skipped).toBe(true);
    const onTablet = tablet.plans.active()!.workouts[0]!.exercises;
    expect(onTablet.map((e) => [e.exerciseId, e.sets, e.targetLoadKg])).toEqual([
      [BENCH.id, 4, 42.5],
      [PUSH_UP.id, 3, null],
      [SQUAT.id, 2, null],
    ]);
  });

  it('SIN-10: séries gravadas nos dois aparelhos na mesma sessão são mantidas', async () => {
    const account = await createAccount(supabase, 'series');
    const phone = await openSyncDevice(supabase, account);
    const tablet = await openSyncDevice(supabase, account);
    const { day } = planOn(phone);
    const session = phone.sessions.start({ workoutId: day.id });
    const bench = session.exercises[0]!.id;
    await settle(phone, tablet);
    phone.sessions.recordSet(bench, 1, values(10, 40));
    tablet.sessions.recordSet(bench, 1, values(8, 45));
    await settle(phone, tablet);
    for (const device of [phone, tablet]) {
      const sets = device.sessions.get(session.id)!.exercises[0]!.sets;
      expect(sets.map((s) => [s.setNumber, s.reps, s.loadKg]).sort()).toEqual([
        [1, 10, 40],
        [1, 8, 45],
      ]);
    }
  });

  it('SIN-09: concluída num aparelho continua concluída, mesmo com série vinda do outro depois', async () => {
    const account = await createAccount(supabase, 'fim');
    const phone = await openSyncDevice(supabase, account);
    const tablet = await openSyncDevice(supabase, account);
    const { day } = planOn(phone);
    const session = phone.sessions.start({ workoutId: day.id });
    await settle(phone, tablet);
    phone.sessions.finish(session.id);
    expect(await phone.sync()).toEqual({ status: 'synced' });
    // O tablet ainda não soube: para ele, a sessão está em andamento.
    tablet.sessions.recordSet(session.exercises[1]!.id, 1, values(15));
    await settle(tablet, phone);
    for (const device of [phone, tablet]) {
      const after = device.sessions.get(session.id)!;
      expect(after.status).toBe('completed');
      expect(after.exercises[1]!.sets.map((s) => s.reps)).toEqual([15]);
      expect(device.sessions.inProgress()).toEqual([]);
    }
  });

  it('EXE-16: uma sessão começada em cada aparelho: depois de sincronizar, as duas ficam em andamento', async () => {
    const account = await createAccount(supabase, 'duas');
    const phone = await openSyncDevice(supabase, account);
    const tablet = await openSyncDevice(supabase, account);
    const { day, other } = planOn(phone);
    await settle(phone, tablet);
    const a = phone.sessions.start({ workoutId: day.id });
    const b = tablet.sessions.start({ workoutId: other.id });
    await settle(phone, tablet);
    for (const device of [phone, tablet]) {
      expect(
        device.sessions
          .inProgress()
          .map((s) => s.id)
          .sort(),
      ).toEqual([a.id, b.id].sort());
    }
  });
});
