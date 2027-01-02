import { spawnSync } from 'node:child_process';
import { join } from 'node:path';

import { buildPrescription, exerciseBySlug } from '../builders/domain';
import { equipmentId } from '../builders/local-context';
import { localSupabase } from '../support/supabase-local';
import { createAccount, openSyncDevice, type SyncDevice } from '../support/sync-device';

/**
 * A conferência que o CI roda no Postgres depois das jornadas (scripts/e2e-check.mjs). Aqui ela
 * roda sobre dados gravados pelo sincronizador de verdade: passa com o esperado e falha com uma
 * sessão a mais ou um aumento que não chegou ao treino.
 */
const supabase = localSupabase();
const BENCH = exerciseBySlug('barbell-bench-press');
const PUSH_UP = exerciseBySlug('push-up');
const SCRIPT = join(__dirname, '..', '..', 'scripts', 'e2e-check.mjs');

function check(runId: string, journey: '01' | '03') {
  const run = spawnSync('node', [SCRIPT, runId, journey], { encoding: 'utf8' });
  return { status: run.status, output: `${run.stdout}${run.stderr}` };
}

async function account(journey: '01' | '03') {
  const created = await createAccount(supabase, `e2e-${journey}`);
  const runId = created.email.slice(`e2e-${journey}-`.length, -'@exemplo.test'.length);
  return { device: await openSyncDevice(supabase, created), runId };
}

/** Um dia com supino 3 × 8–12 e 40 kg; 3 × 12 concluído: a sugestão é 42,5 kg. */
function trainedAtMax(device: SyncDevice) {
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
  const day = device.plans.createManual({ days: 1, environmentId: gym.id }).workouts[0]!;
  const bench = device.plans.addExercise(
    day.id,
    BENCH.id,
    buildPrescription({ loadKg: 40, loadMode: 'total' }),
  );
  const start = () => device.sessions.start({ workoutId: day.id });
  const finish = (session: ReturnType<typeof start>) => {
    [1, 2, 3].forEach((n) =>
      device.sessions.recordSet(session.exercises[0]!.id, n, {
        reps: 12,
        durationS: null,
        loadKg: 40,
      }),
    );
    device.sessionEnd.finish(session.id);
  };
  finish(start());
  return { start, finish, bench, day };
}

describe('conferência das jornadas no Postgres local', () => {
  it('E2E-01: passa com o aumento aceito e aplicado; falha pendente ou fora do treino', async () => {
    const { device, runId } = await account('01');
    const { bench } = trainedAtMax(device);
    const before = check(runId, '01');
    expect(before.output).toContain(
      'FALHOU E2E-01: a conta e o treino concluído chegaram ao servidor',
    );
    expect(await device.sync()).toEqual({ status: 'synced' });
    expect(check(runId, '01').status).toBe(1);

    const [suggestion] = device.suggestions.pending();
    expect(device.suggestions.accept(suggestion!.id)).toBe('accepted');
    expect(await device.sync()).toEqual({ status: 'synced' });
    const result = check(runId, '01');
    expect(result.output).not.toContain('FALHOU');
    expect(result.status).toBe(0);

    // A carga volta para 40 kg: o treino já não traz o valor aceito.
    device.plans.updateExercise(bench.id, {
      prescription: buildPrescription({ loadKg: 40, loadMode: 'total' }),
    });
    expect(await device.sync()).toEqual({ status: 'synced' });
    const reverted = check(runId, '01');
    expect(reverted.status).toBe(1);
    expect(reverted.output).toContain('FALHOU E2E-01: o próximo treino traz o valor aceito');
  });

  it('E2E-03: passa com uma sessão e as séries; falha sem elas, sem a edição, em andamento ou duplicada', async () => {
    const { device, runId } = await account('03');
    const { start, finish, day } = trainedAtMax(device);
    // A edição do plano: um exercício entra e sai.
    const pushUp = device.plans.addExercise(day.id, PUSH_UP.id, buildPrescription({}));
    device.plans.removeExercise(pushUp.id);
    // Antes de sincronizar, o servidor não tem a sessão nem as séries.
    const before = check(runId, '03');
    expect(before.status).toBe(1);
    expect(before.output).toContain('FALHOU SIN-23: as séries da sessão chegaram');
    expect(before.output).toContain(
      'FALHOU E2E-03: o exercício tirado do plano no modo avião chegou como removido',
    );
    expect(await device.sync()).toEqual({ status: 'synced' });
    const result = check(runId, '03');
    expect(result.output).not.toContain('FALHOU');
    expect(result.status).toBe(0);

    // Uma sessão começada e enviada sem concluir.
    const open = start();
    expect(await device.sync()).toEqual({ status: 'synced' });
    const inProgress = check(runId, '03');
    expect(inProgress.status).toBe(1);
    expect(inProgress.output).toContain(
      'FALHOU E2E-03: nenhuma sessão ficou em andamento no servidor',
    );

    finish(open);
    expect(await device.sync()).toEqual({ status: 'synced' });
    const twice = check(runId, '03');
    expect(twice.status).toBe(1);
    expect(twice.output).toContain('FALHOU E2E-03: o treino feito no modo avião chegou uma vez só');
  });
});
