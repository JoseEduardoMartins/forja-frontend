import { router } from 'expo-router';
import { act, fireEvent, renderRouter, screen } from 'expo-router/testing-library';

import { createEnvironmentsRepository } from '../../src/data/repositories/environments';
import { createHealthScreeningsRepository } from '../../src/data/repositories/health-screenings';
import { createPlansRepository } from '../../src/data/repositories/plans';
import { createPreferencesRepository } from '../../src/data/repositories/profile';
import { pendingItems } from '../../src/data/sync/outbox';
import { CONSENT_VERSION } from '../../src/domain/profile/consent';
import { SCREENING_QUESTIONS, type ScreeningAnswers } from '../../src/domain/profile/screening';
import type { AuthRuntime } from '../../src/features/auth/runtime';
import type { DataRuntime } from '../../src/features/sync/runtime';
import { buildPrescription, exerciseBySlug } from '../builders/domain';
import { equipmentId } from '../builders/local-context';
import { ANA, fakeAuthRuntime } from '../support/fake-auth-runtime';
import { fakeDataRuntime } from '../support/fake-data-runtime';

let mockRuntime: AuthRuntime;
jest.mock('@/features/auth/runtime', () => ({ getAuthRuntime: () => mockRuntime }));
let mockData: DataRuntime;
jest.mock('@/features/sync/runtime', () => ({ getDataRuntime: () => mockData }));

async function settle() {
  for (let i = 0; i < 20; i++) await act(async () => Promise.resolve());
}

const noRisk = Object.fromEntries(
  SCREENING_QUESTIONS.map((q) => [q.key, false]),
) as ScreeningAnswers;
const BARBELL_SQUAT = exerciseBySlug('barbell-back-squat');
const PUSH_UP = exerciseBySlug('push-up');
const GYM_EQUIPMENT = ['barbell', 'squat-rack', 'dumbbells', 'flat-bench', 'mat'];

/**
 * Ana com o questionário feito, a "Academia" (padrão, com barra e suporte) e a "Casa" (colchonete),
 * e um plano de um dia na Academia com o agachamento com barra e a flexão.
 */
async function open({ removeGym = false } = {}) {
  const data = fakeDataRuntime();
  const ids = { gym: '', home: '', day: '' };
  data.seed(ANA.id, (ctx) => {
    createPreferencesRepository(ctx).save({
      goal: 'general_health',
      daysPerWeek: 1,
      sessionMinutes: 45,
      trainingStyle: 'balanced',
      priorityMuscleIds: [],
    });
    createHealthScreeningsRepository(ctx).record({
      answers: noRisk,
      consent: { version: CONSENT_VERSION, acceptedAt: '2027-03-01T10:00:00.000Z' },
    });
    const environments = createEnvironmentsRepository(ctx);
    ids.gym = environments.create({
      name: 'Academia',
      type: 'gym',
      isDefault: true,
      equipment: GYM_EQUIPMENT.map((slug) => ({ equipmentId: equipmentId(slug) })),
    }).id;
    ids.home = environments.create({
      name: 'Casa',
      type: 'home',
      equipment: [{ equipmentId: equipmentId('mat') }],
    }).id;
    const plans = createPlansRepository(ctx);
    ids.day = plans.createManual({ days: 1, environmentId: ids.gym }).workouts[0]!.id;
    plans.addExercise(ids.day, BARBELL_SQUAT.id, buildPrescription());
    plans.addExercise(ids.day, PUSH_UP.id, buildPrescription());
    if (removeGym) environments.remove(ids.gym);
  });
  mockRuntime = (await fakeAuthRuntime({ signedIn: true })).runtime;
  mockData = data.runtime;
  await renderRouter('./app', { initialUrl: '/workout' });
  await screen.findAllByRole('header');
  await settle();
  const db = () => data.files.get(ANA.id)!.db;
  const ctx = () => ({ db: db(), userId: ANA.id, now: () => '', newId: () => '' });
  return {
    ids,
    db,
    day: () => createPlansRepository(ctx()).active()!.workouts[0]!,
    gymEquipment: () =>
      createEnvironmentsRepository(ctx())
        .equipmentOf(ids.gym)
        .map((e) => e.equipmentId)
        .sort(),
  };
}

const tap = async (testID: string) => {
  await fireEvent.press(screen.getByTestId(testID));
  await settle();
};

describe('escolher o ambiente de cada dia (decisão 95)', () => {
  it('AMB-19: trocar para a Casa mostra a troca; "Aplicar trocas" grava ambiente e exercícios juntos', async () => {
    const app = await open();
    expect(screen.getByTestId('workout-day-0-info')).toHaveTextContent(/^Academia/);
    await tap('workout-day-0-environment');
    expect(screen.getByRole('header', { name: 'Onde fazer Treino A' })).toBeTruthy();
    await tap(`day-env-${app.ids.home}`);
    expect(screen.getByTestId('day-env-change-0')).toHaveTextContent(
      new RegExp(`^${BARBELL_SQUAT.name} → .+`),
    );
    expect(screen.queryByTestId('day-env-change-1')).toBeNull();
    expect(screen.getByTestId('day-env-apply')).toHaveTextContent('Aplicar trocas');
    await tap('day-env-apply');
    expect(screen.getByTestId('workout-day-0-info')).toHaveTextContent(/^Casa/);
    const day = app.day();
    expect(day.environmentId).toBe(app.ids.home);
    expect(day.exercises.map((e) => e.exerciseId)).not.toContain(BARBELL_SQUAT.id);
    expect(day.exercises[1]!.exerciseId).toBe(PUSH_UP.id);
  });

  it('AMB-19: "Cancelar" depois de ver as trocas não muda nada', async () => {
    const app = await open();
    const before = app.day();
    const queued = pendingItems(app.db()).length;
    await tap('workout-day-0-environment');
    await tap(`day-env-${app.ids.home}`);
    expect(screen.getByTestId('day-env-review')).toBeTruthy();
    await tap('day-env-cancel');
    expect(app.day()).toEqual(before);
    expect(pendingItems(app.db())).toHaveLength(queued);
    expect(screen.getByTestId('workout-day-0-info')).toHaveTextContent(/^Academia/);
  });

  it('AMB-19: quando tudo dá no outro lugar, só o ambiente muda', async () => {
    const app = await open();
    await tap('workout-day-0-environment');
    await tap(`day-env-${app.ids.home}`);
    await tap('day-env-apply');
    await tap('workout-day-0-environment');
    await tap(`day-env-${app.ids.gym}`);
    expect(screen.getByTestId('day-env-same')).toHaveTextContent(
      'Todos os exercícios dão para fazer neste ambiente.',
    );
    const exercises = app.day().exercises.map((e) => e.exerciseId);
    await tap('day-env-apply');
    expect(app.day().environmentId).toBe(app.ids.gym);
    expect(app.day().exercises.map((e) => e.exerciseId)).toEqual(exercises);
  });
});

describe('treino sem ambiente (decisão 96)', () => {
  it('AMB-09: com o ambiente excluído, Meu treino pede outro, e escolher resolve', async () => {
    const app = await open({ removeGym: true });
    expect(screen.getByTestId('workout-day-0-info')).toHaveTextContent(/^Sem ambiente/);
    expect(screen.getByTestId('workout-day-0-no-environment')).toHaveTextContent(
      'Escolha onde fazer este treino.',
    );
    expect(screen.getByTestId('workout-day-0-environment')).toHaveTextContent('Escolher ambiente');
    expect(app.day().exercises).toHaveLength(2);
    await tap('workout-day-0-environment');
    expect(screen.getByTestId('day-env-missing')).toBeTruthy();
    await tap(`day-env-${app.ids.home}`);
    await tap('day-env-apply');
    expect(screen.queryByTestId('workout-day-0-no-environment')).toBeNull();
    expect(app.day().environmentId).toBe(app.ids.home);
  });
});

describe('editar os equipamentos de um ambiente com treino (AMB-10)', () => {
  it('AMB-10: tirar a barra mostra o que muda; "Voltar à lista" não grava nada', async () => {
    const app = await open();
    const before = app.day();
    const equipment = app.gymEquipment();
    const queued = pendingItems(app.db()).length;
    await act(async () => router.push(`/environment/${app.ids.gym}`));
    await settle();
    await tap('equipment-barbell');
    await tap('environment-save');
    expect(screen.getByTestId(`environment-changes-${app.ids.day}`)).toHaveTextContent(
      new RegExp(`${BARBELL_SQUAT.name} → `),
    );
    await tap('environment-changes-cancel');
    expect(screen.queryByTestId('environment-changes')).toBeNull();
    expect(app.gymEquipment()).toEqual(equipment);
    expect(app.day()).toEqual(before);
    expect(pendingItems(app.db())).toHaveLength(queued);
  });

  it('AMB-10: "Salvar e aplicar trocas" grava os equipamentos e o treino', async () => {
    const app = await open();
    await act(async () => router.push(`/environment/${app.ids.gym}`));
    await settle();
    await tap('equipment-barbell');
    await tap('environment-save');
    await tap('environment-changes-apply');
    expect(app.gymEquipment()).not.toContain(equipmentId('barbell'));
    expect(app.day().exercises.map((e) => e.exerciseId)).not.toContain(BARBELL_SQUAT.id);
    expect(app.day().environmentId).toBe(app.ids.gym);
  });

  it('AMB-10: mudar a lista depois de abrir a revisão pede revisar de novo, sem gravar', async () => {
    const app = await open();
    await act(async () => router.push(`/environment/${app.ids.gym}`));
    await settle();
    await tap('equipment-barbell');
    await tap('environment-save');
    await tap('equipment-dumbbells');
    await tap('environment-changes-apply');
    expect(screen.getByTestId('environment-changes')).toBeTruthy();
    expect(app.gymEquipment()).toContain(equipmentId('barbell'));
    expect(app.day().exercises.map((e) => e.exerciseId)).toContain(BARBELL_SQUAT.id);
  });

  it('AMB-10: mudança que não afeta treino salva direto', async () => {
    const app = await open();
    await act(async () => router.push(`/environment/${app.ids.gym}`));
    await settle();
    await tap('equipment-flat-bench');
    await tap('environment-save');
    expect(screen.queryByTestId('environment-changes')).toBeNull();
    expect(app.gymEquipment()).not.toContain(equipmentId('flat-bench'));
    expect(app.day().exercises.map((e) => e.exerciseId)).toEqual([BARBELL_SQUAT.id, PUSH_UP.id]);
  });
});
