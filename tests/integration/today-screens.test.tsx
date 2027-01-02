import { act, fireEvent, renderRouter, screen } from 'expo-router/testing-library';

import type { LocalContext } from '../../src/data/local/context';
import { workoutSessions } from '../../src/data/local/schema';
import { createEnvironmentsRepository } from '../../src/data/repositories/environments';
import { createHealthScreeningsRepository } from '../../src/data/repositories/health-screenings';
import { createPlansRepository } from '../../src/data/repositories/plans';
import { createPreferencesRepository } from '../../src/data/repositories/profile';
import { createSessionsRepository } from '../../src/data/repositories/sessions';
import { pendingItems } from '../../src/data/sync/outbox';
import { CONSENT_VERSION } from '../../src/domain/profile/consent';
import { SCREENING_QUESTIONS, type ScreeningAnswers } from '../../src/domain/profile/screening';
import type { AuthRuntime } from '../../src/features/auth/runtime';
import type { DataRuntime } from '../../src/features/sync/runtime';
import { buildPrescription, exerciseBySlug } from '../builders/domain';
import { equipmentId } from '../builders/local-context';
import { pressTwiceAtOnce } from '../support/double-press';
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

type Ids = { gym: string; home: string | null; a: string; b: string; c: string };

/**
 * Ana com o questionário feito, a "Academia" (padrão, com barra e suporte), a "Casa" (colchonete)
 * e um plano de três dias na Academia: A e B com agachamento com barra e flexão; C vazio.
 */
async function open(
  options: { withHome?: boolean; before?: (ctx: LocalContext, ids: Ids) => void } = {},
) {
  const data = fakeDataRuntime();
  const ids: Ids = { gym: '', home: null, a: '', b: '', c: '' };
  data.seed(ANA.id, (ctx) => {
    createPreferencesRepository(ctx).save({
      goal: 'general_health',
      daysPerWeek: 3,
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
      equipment: ['barbell', 'squat-rack', 'mat'].map((slug) => ({
        equipmentId: equipmentId(slug),
      })),
    }).id;
    if (options.withHome !== false) {
      ids.home = environments.create({
        name: 'Casa',
        type: 'home',
        equipment: [{ equipmentId: equipmentId('mat') }],
      }).id;
    }
    const plans = createPlansRepository(ctx);
    const [a, b, c] = plans.createManual({ days: 3, environmentId: ids.gym }).workouts;
    Object.assign(ids, { a: a!.id, b: b!.id, c: c!.id });
    for (const day of [a!, b!]) {
      plans.addExercise(
        day.id,
        BARBELL_SQUAT.id,
        buildPrescription({ loadKg: 40, loadMode: 'total' }),
      );
      plans.addExercise(day.id, PUSH_UP.id, buildPrescription());
    }
    options.before?.(ctx, ids);
  });
  mockRuntime = (await fakeAuthRuntime({ signedIn: true })).runtime;
  mockData = data.runtime;
  await renderRouter('./app', { initialUrl: '/' });
  await screen.findAllByRole('header');
  await settle();
  const db = () => data.files.get(ANA.id)!.db;
  const ctx = () => ({
    db: db(),
    userId: ANA.id,
    now: () => '2027-03-10T12:00:00.000Z',
    newId: () => '',
  });
  return {
    ids,
    db,
    sessions: () => createSessionsRepository(ctx()),
    /** Grava direto, como a sincronização faria, uma sessão de B começada no outro aparelho. */
    openFromOtherDevice: () => insertOtherDeviceSession(db(), ids),
    plan: () => createPlansRepository(ctx()).active(),
  };
}

const tap = async (testID: string) => {
  await fireEvent.press(screen.getByTestId(testID));
  await settle();
};

const OTHER_DEVICE = '0c0c0c0c-0000-4000-8000-00000000000c';

/** Uma sessão de A começada aqui e uma de B que chegou de outro aparelho pela sincronização. */
function twoOpen(ctx: LocalContext, ids: Ids) {
  createSessionsRepository(ctx).start({ workoutId: ids.a });
  insertOtherDeviceSession(ctx.db, ids);
}

function insertOtherDeviceSession(db: LocalContext['db'], ids: Ids) {
  db.insert(workoutSessions)
    .values({
      id: OTHER_DEVICE,
      userId: ANA.id,
      workoutId: ids.b,
      environmentId: ids.gym,
      environmentSnapshot: { name: 'Academia', equipment: [] },
      workoutNameSnapshot: 'Treino B',
      status: 'in_progress',
      startedAt: '2027-03-10T11:00:00.000Z',
      finishedAt: null,
      notes: null,
      createdAt: '2027-03-10T11:00:00.000Z',
      updatedAt: '2027-03-10T11:00:00.000Z',
      deletedAt: null,
    })
    .run();
}

describe('Hoje: próximo treino (decisão 109)', () => {
  it('EXE-20: sem sessão, o próximo é o primeiro dia; depois de concluir A, é o B', async () => {
    await open({
      before: (ctx, ids) => {
        const sessions = createSessionsRepository(ctx);
        sessions.finish(sessions.start({ workoutId: ids.a }).id);
      },
    });
    expect(screen.getByTestId('next-workout-name')).toHaveTextContent('Treino B');
    expect(screen.getByTestId('next-workout-info')).toHaveTextContent(
      /^Academia · 2 exercícios · cerca de/,
    );
  });

  it('EXE-20: sem nenhuma sessão, é o Treino A', async () => {
    await open();
    expect(screen.getByTestId('next-workout-name')).toHaveTextContent('Treino A');
  });

  it('EXE-10: "Começar" abre a sessão com o treino copiado; voltar mostra "Continuar"', async () => {
    const app = await open();
    await tap('session-start');
    const [session] = app.sessions().inProgress();
    expect(session).toMatchObject({ workoutId: app.ids.a, workoutNameSnapshot: 'Treino A' });
    expect(screen.getByRole('header', { name: 'Treino A' })).toBeTruthy();
    expect(screen.getByTestId('session-environment')).toHaveTextContent('Em Academia');
    expect(screen.getByTestId('session-exercise-0')).toHaveTextContent(
      new RegExp(BARBELL_SQUAT.name),
    );
    expect(screen.getByTestId('session-exercise-0')).toHaveTextContent(/3 × 8–12, 40 kg/);
    await tap('session-back');
    expect(screen.getByTestId('session-open')).toHaveTextContent(/Treino A/);
    expect(screen.queryByTestId('session-start')).toBeNull();
  });

  it('EXE-05: toque duplo em "Começar" começa uma sessão só', async () => {
    const app = await open();
    const queued = pendingItems(app.db(), 1000).length;
    await pressTwiceAtOnce(screen.getByTestId('session-start'));
    await settle();
    expect(app.sessions().inProgress()).toHaveLength(1);
    const sent = pendingItems(app.db(), 1000).slice(queued);
    expect(sent.filter((i) => i.tableName === 'workout_sessions')).toHaveLength(1);
    // O segundo toque leva à mesma sessão, sem erro.
    expect(screen.getByRole('header', { name: 'Treino A' })).toBeTruthy();
    expect(screen.queryByTestId('session-start-error')).toBeNull();
  });

  it('EXE-20: dá para fazer outro dia hoje (decisão 109)', async () => {
    const app = await open();
    await tap(`today-day-${app.ids.b}`);
    expect(screen.getByTestId('next-workout-name')).toHaveTextContent('Treino B');
    await tap('session-start');
    expect(app.sessions().inProgress()[0]!.workoutId).toBe(app.ids.b);
  });

  it('EXE-20: dia sem exercícios não tem "Começar" (decisão 109)', async () => {
    const app = await open();
    await tap(`today-day-${app.ids.c}`);
    expect(screen.getByTestId('next-workout-empty')).toBeTruthy();
    expect(screen.queryByTestId('session-start')).toBeNull();
    expect(screen.queryByTestId('session-elsewhere')).toBeNull();
  });
});

describe('Hoje: sessão em andamento', () => {
  it('EXE-15: ao abrir com sessão em andamento, oferece "Continuar", que abre a sessão', async () => {
    await open({
      before: (ctx, ids) => {
        createSessionsRepository(ctx).start({ workoutId: ids.b });
      },
    });
    expect(screen.queryByTestId('next-workout')).toBeNull();
    expect(screen.getByTestId('session-open')).toHaveTextContent(/Treino B/);
    await tap('session-continue');
    expect(screen.getByRole('header', { name: 'Treino B' })).toBeTruthy();
  });

  it('EXE-16: duas em andamento: concluir uma deixa continuar a outra', async () => {
    const app = await open({ before: twoOpen });
    expect(screen.getByTestId('sessions-conflict')).toHaveTextContent(/^2 treinos em andamento/);
    expect(screen.queryByTestId('session-continue')).toBeNull();
    expect(screen.getByTestId(`conflict-${OTHER_DEVICE}`)).toHaveTextContent(/Treino B/);
    await tap(`conflict-${OTHER_DEVICE}-finish`);
    expect(app.sessions().get(OTHER_DEVICE)!.status).toBe('completed');
    expect(screen.queryByTestId('sessions-conflict')).toBeNull();
    expect(screen.getByTestId('session-open')).toHaveTextContent(/Treino A/);
  });

  it('EXE-16: descartar pede confirmação; "Manter" não muda nada', async () => {
    const app = await open({ before: twoOpen });
    const queued = pendingItems(app.db(), 1000).length;
    await tap(`conflict-${OTHER_DEVICE}-discard`);
    expect(screen.getByTestId(`conflict-${OTHER_DEVICE}-discard-question`)).toBeTruthy();
    await tap(`conflict-${OTHER_DEVICE}-discard-cancel`);
    expect(app.sessions().inProgress()).toHaveLength(2);
    expect(pendingItems(app.db(), 1000)).toHaveLength(queued);
    await tap(`conflict-${OTHER_DEVICE}-discard`);
    await tap(`conflict-${OTHER_DEVICE}-discard-confirm`);
    expect(app.sessions().get(OTHER_DEVICE)!.status).toBe('abandoned');
    expect(screen.getByTestId('session-open')).toHaveTextContent(/Treino A/);
  });
});

describe('Treinar em outro lugar hoje', () => {
  it('EXE-06: mostra as trocas antes de começar; a sessão é adaptada e o plano não muda', async () => {
    const app = await open();
    const plan = app.plan();
    await tap('session-elsewhere');
    await tap(`elsewhere-env-${app.ids.home}`);
    expect(screen.getByTestId('elsewhere-change-0')).toHaveTextContent(
      new RegExp(`^${BARBELL_SQUAT.name} → .+`),
    );
    expect(app.sessions().inProgress()).toEqual([]);
    await tap('elsewhere-start');
    const [session] = app.sessions().inProgress();
    expect(session).toMatchObject({ workoutId: app.ids.a, environmentId: app.ids.home });
    const exercises = app.sessions().get(session!.id)!.exercises;
    expect(exercises.map((e) => e.exerciseId)).not.toContain(BARBELL_SQUAT.id);
    expect(exercises.every((e) => e.prescription.origin === 'adapted')).toBe(true);
    expect(screen.getByTestId('session-environment')).toHaveTextContent('Em Casa');
    expect(app.plan()).toEqual(plan);
  });

  it('EXE-05: com um treino em andamento (de outro aparelho), avisa e não começa outro', async () => {
    const app = await open();
    // A revisão está aberta quando chega, pela sincronização, uma sessão do outro aparelho.
    await tap('session-elsewhere');
    await tap(`elsewhere-env-${app.ids.home}`);
    app.openFromOtherDevice();
    await tap('elsewhere-start');
    expect(screen.getByTestId('elsewhere-error')).toHaveTextContent(
      'Já há um treino em andamento. Continue ou conclua esse em Hoje.',
    );
    expect(
      app
        .sessions()
        .inProgress()
        .map((s) => s.id),
    ).toEqual([OTHER_DEVICE]);
  });

  it('EXE-06: "Cancelar" não começa nada', async () => {
    const app = await open();
    await tap('session-elsewhere');
    await tap(`elsewhere-env-${app.ids.home}`);
    await tap('elsewhere-cancel');
    expect(app.sessions().inProgress()).toEqual([]);
    expect(screen.getByTestId('next-workout')).toBeTruthy();
  });

  it('EXE-06: sem outro ambiente, pede para cadastrar um', async () => {
    await open({ withHome: false });
    await tap('session-elsewhere');
    expect(screen.getByText('Cadastre outro lugar')).toBeTruthy();
    expect(screen.getByTestId('elsewhere-create')).toBeTruthy();
  });
});
