import { buildPrescription, exerciseBySlug } from '../builders/domain';
import { equipmentId } from '../builders/local-context';
import { localSupabase } from '../support/supabase-local';
import { createAccount, openSyncDevice, type SyncDevice } from '../support/sync-device';

const supabase = localSupabase();
const BENCH = exerciseBySlug('barbell-bench-press');

async function settle(...devices: SyncDevice[]) {
  for (let round = 0; round < 2; round += 1) {
    for (const device of devices) expect(await device.sync()).toEqual({ status: 'synced' });
  }
}

/** Perfil, preferências e um dia na Academia com supino (3 × 8–12, 40 kg), no aparelho dado. */
function planOn(device: SyncDevice) {
  device.profile.save({
    name: 'Ana',
    birthDate: '1990-05-20',
    heightCm: 165,
    experienceLevel: 'intermediate',
  });
  device.preferences.save({
    goal: 'strength',
    daysPerWeek: 3,
    sessionMinutes: 45,
    trainingStyle: 'weights',
    priorityMuscleIds: [],
  });
  const gym = device.environments.create({
    name: 'Academia',
    type: 'gym',
    isDefault: true,
    equipment: [
      { equipmentId: equipmentId('barbell') },
      { equipmentId: equipmentId('flat-bench') },
    ],
  });
  const day = device.plans.createManual({ days: 2, environmentId: gym.id }).workouts[0]!;
  const bench = device.plans.addExercise(
    day.id,
    BENCH.id,
    buildPrescription({ loadKg: 40, loadMode: 'total' }),
  );
  return { day, bench };
}

/** 3 × 12 com 40 kg no supino, concluída: a sugestão é subir para 42,5 kg. */
function trainAtMax(device: SyncDevice, workoutId: string) {
  const session = device.sessions.start({ workoutId });
  [1, 2, 3].forEach((n) =>
    device.sessions.recordSet(session.exercises[0]!.id, n, {
      reps: 12,
      durationS: null,
      loadKg: 40,
    }),
  );
  device.sessionEnd.finish(session.id);
  return session;
}

const benchLoad = (device: SyncDevice, id: string) =>
  device.plans
    .active()!
    .workouts.flatMap((w) => w.exercises)
    .find((e) => e.id === id)!.targetLoadKg;

describe('sugestões e histórico no Supabase local', () => {
  it('PRO-41: a sugestão criada num aparelho chega ao outro com o mesmo motivo, pendente', async () => {
    const account = await createAccount(supabase, 'sugestao');
    const phone = await openSyncDevice(supabase, account);
    const tablet = await openSyncDevice(supabase, account);
    const { day } = planOn(phone);
    trainAtMax(phone, day.id);
    await settle(phone, tablet);

    const [received] = tablet.suggestions.pending();
    expect(received).toEqual(phone.suggestions.pending()[0]);
    expect(received).toMatchObject({
      action: 'increase',
      suggestedValue: 42.5,
      status: 'pending',
      message:
        'Você completou 12 repetições em todas as séries. Tente 42,5 kg no próximo treino, começando com 8 repetições.',
    });
  });

  it('PRO-30: aceita nos dois aparelhos, sem internet em um deles, fica aplicada uma vez só', async () => {
    const account = await createAccount(supabase, 'aceita2x');
    const phone = await openSyncDevice(supabase, account);
    const tablet = await openSyncDevice(supabase, account);
    const { day, bench } = planOn(phone);
    const session = trainAtMax(phone, day.id);
    await settle(phone, tablet);
    const id = phone.suggestions.pending()[0]!.id;

    expect(phone.suggestions.accept(id)).toBe('accepted');
    expect(await phone.sync()).toEqual({ status: 'synced' });
    // O tablet ainda não recebeu: aceita também, sobre o treino de antes.
    expect(tablet.suggestions.accept(id)).toBe('accepted');
    await settle(tablet, phone);

    for (const device of [phone, tablet]) {
      expect(benchLoad(device, bench.id)).toBe(42.5);
      expect(device.suggestions.forSession(session.id)[0]!.status).toBe('accepted');
    }
    const { data } = await phone.client
      .from('progression_suggestions')
      .select('status, suggested_value')
      .eq('id', id)
      .single();
    expect(data).toEqual({ status: 'accepted', suggested_value: 42.5 });
  });

  it('PRO-30: o aparelho que recebe a aceita de outro não aplica de novo', async () => {
    const account = await createAccount(supabase, 'recebe');
    const phone = await openSyncDevice(supabase, account);
    const tablet = await openSyncDevice(supabase, account);
    const { day, bench } = planOn(phone);
    const session = trainAtMax(phone, day.id);
    await settle(phone, tablet);
    const id = phone.suggestions.pending()[0]!.id;
    phone.suggestions.accept(id);
    await settle(phone, tablet);

    expect(tablet.suggestions.accept(id)).toBe('already_applied');
    expect(benchLoad(tablet, bench.id)).toBe(42.5);
    expect(tablet.suggestions.forSession(session.id)[0]!.status).toBe('accepted');
  });

  it('EXE-24: o histórico do outro aparelho mostra as mesmas sessões, com o resumo (decisão 139)', async () => {
    const account = await createAccount(supabase, 'historico');
    const phone = await openSyncDevice(supabase, account);
    const tablet = await openSyncDevice(supabase, account);
    const { day } = planOn(phone);
    const first = trainAtMax(phone, day.id);
    const discarded = phone.sessions.start({ workoutId: day.id });
    phone.sessions.abandon(discarded.id);
    await settle(phone, tablet);

    expect(tablet.history.page()).toEqual(phone.history.page());
    expect(tablet.history.page().entries.map((e) => [e.id, e.status])).toEqual([
      [discarded.id, 'abandoned'],
      [first.id, 'completed'],
    ]);
    expect(tablet.history.detail(first.id)!.summary).toEqual(
      phone.history.detail(first.id)!.summary,
    );
    expect(tablet.history.series(BENCH.id)).toEqual(phone.history.series(BENCH.id));
  });
});
