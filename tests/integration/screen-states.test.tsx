import { act, fireEvent, renderRouter, screen } from 'expo-router/testing-library';

import { createEnvironmentsRepository } from '../../src/data/repositories/environments';
import { createHealthScreeningsRepository } from '../../src/data/repositories/health-screenings';
import { createPlansRepository } from '../../src/data/repositories/plans';
import { createPreferencesRepository } from '../../src/data/repositories/profile';
import { createSessionEnd } from '../../src/data/repositories/session-end';
import { createSessionsRepository } from '../../src/data/repositories/sessions';
import { CONSENT_VERSION } from '../../src/domain/profile/consent';
import { SCREENING_QUESTIONS, type ScreeningAnswers } from '../../src/domain/profile/screening';
import type { AuthRuntime } from '../../src/features/auth/runtime';
import type { SessionDevice } from '../../src/features/session/device';
import { OFFLINE_NOTICE } from '../../src/features/sync/OfflineNotice';
import type { DataRuntime } from '../../src/features/sync/runtime';
import { buildPrescription, exerciseBySlug } from '../builders/domain';
import { ANA, fakeAuthRuntime } from '../support/fake-auth-runtime';
import { fakeDataRuntime } from '../support/fake-data-runtime';
import { fakeSessionDevice } from '../support/fake-session-device';

let mockRuntime: AuthRuntime;
jest.mock('@/features/auth/runtime', () => ({ getAuthRuntime: () => mockRuntime }));
let mockData: DataRuntime;
jest.mock('@/features/sync/runtime', () => ({ getDataRuntime: () => mockData }));
let mockDevice: SessionDevice;
jest.mock('@/features/session/device', () => ({ getSessionDevice: () => mockDevice }));

async function settle() {
  for (let i = 0; i < 20; i++) await act(async () => Promise.resolve());
}

const noRisk = Object.fromEntries(
  SCREENING_QUESTIONS.map((q) => [q.key, false]),
) as ScreeningAnswers;

type Ids = { workout: string; session: string; sessionExercise: string; finished: string };

/**
 * Ana com um plano de um dia (flexão) e, com `plan`, uma sessão concluída e outra em andamento.
 * Sem `plan`, a conta só concluiu o questionário.
 */
async function prepare({ plan = true }: { plan?: boolean } = {}) {
  const data = fakeDataRuntime();
  const ids: Ids = { workout: '', session: '', sessionExercise: '', finished: '' };
  data.seed(ANA.id, (ctx) => {
    createPreferencesRepository(ctx).save({
      goal: 'general_health',
      daysPerWeek: 1,
      sessionMinutes: 30,
    });
    createHealthScreeningsRepository(ctx).record({
      answers: noRisk,
      consent: { version: CONSENT_VERSION, acceptedAt: '2027-03-01T10:00:00.000Z' },
    });
    if (!plan) return;
    const home = createEnvironmentsRepository(ctx).create({
      name: 'Casa',
      type: 'home',
      isDefault: true,
    }).id;
    const plans = createPlansRepository(ctx);
    const [a] = plans.createManual({ days: 1, environmentId: home }).workouts;
    plans.addExercise(a!.id, exerciseBySlug('push-up').id, buildPrescription({ sets: 1 }));
    const sessions = createSessionsRepository(ctx);
    const done = sessions.start({ workoutId: a!.id });
    sessions.recordSet(done.exercises[0]!.id, 1, { reps: 10, durationS: null, loadKg: null });
    createSessionEnd(ctx).finish(done.id);
    const open = sessions.start({ workoutId: a!.id });
    Object.assign(ids, {
      workout: a!.id,
      session: open.id,
      sessionExercise: open.exercises[0]!.id,
      finished: done.id,
    });
  });
  mockDevice = fakeSessionDevice().device;
  mockRuntime = (await fakeAuthRuntime({ signedIn: true })).runtime;
  mockData = data.runtime;
  return { data, ids };
}

type Node = { props: Record<string, unknown>; children: (Node | string)[] | null };

/** O `testID` do primeiro elemento do conteúdo da tela da frente. */
function firstInScreen(): unknown {
  const scrolls: Node[] = [];
  const walk = (node: Node | string | null) => {
    if (!node || typeof node === 'string') return;
    if (node.props.testID === 'screen-scroll') scrolls.push(node);
    node.children?.forEach(walk);
  };
  const root = screen.toJSON() as Node | Node[] | null;
  (Array.isArray(root) ? root : [root]).forEach(walk);
  // ScrollView → contêiner do conteúdo → a View da tela → primeiro item.
  let node: Node | string | undefined = scrolls.at(-1);
  for (let depth = 0; depth < 3 && node && typeof node === 'object'; depth++) {
    node = node.children?.[0];
  }
  return node && typeof node === 'object' ? node.props.testID : undefined;
}

async function render(url: string) {
  await renderRouter('./app', { initialUrl: url });
  await settle();
}

describe('estados das telas', () => {
  it('A11Y-01: enquanto o banco abre, as abas mostram o carregando ao leitor de tela', async () => {
    const { data } = await prepare();
    const release = data.holdOpen();
    await render('/');
    expect(screen.getByRole('progressbar', { name: 'Carregando…' })).toBeOnTheScreen();
    await act(async () => release());
    await settle();
    expect(screen.queryByRole('progressbar')).toBeNull();
    expect(screen.getAllByRole('header').length).toBeGreaterThan(0);
  });

  it('A11Y-01: se o banco não abre, o erro é anunciado e "Tentar de novo" abre outra vez', async () => {
    const { data } = await prepare();
    data.failOpen(2);
    await render('/history');
    expect(screen.getByRole('alert')).toHaveTextContent(
      /Não foi possível abrir os dados deste aparelho\./,
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Tentar de novo' }));
    await settle();
    // Falhou de novo: o erro continua, sem travar.
    expect(screen.getByRole('alert')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Tentar de novo' }));
    await settle();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByTestId('calendar-title')).toBeOnTheScreen();
  });

  it.each([
    ['Hoje', '/', 'start-plan'],
    ['Meu treino', '/workout', 'start-plan'],
    ['Histórico', '/history', null],
  ] as const)('A11Y-01: %s vazio diz o que fazer', async (_tab, url, testID) => {
    await prepare({ plan: false });
    await render(url);
    if (testID)
      expect(screen.getByTestId(testID)).toHaveTextContent(/Você ainda não tem um treino/);
    else expect(screen.getByText('Nenhuma sessão registrada')).toBeOnTheScreen();
  });

  const routes: [string, (ids: Ids) => string][] = [
    ['Hoje', () => '/'],
    ['Meu treino', () => '/workout'],
    ['Histórico', () => '/history'],
    ['Perfil', () => '/profile'],
    ['treino em andamento', (ids) => `/session/${ids.session}`],
    ['adicionar exercício ao treino', (ids) => `/session-add/${ids.session}`],
    ['editar exercício do treino', (ids) => `/session-exercise/${ids.sessionExercise}`],
    ['treinar em outro lugar hoje', (ids) => `/session-elsewhere/${ids.workout}`],
    ['resumo do treino', (ids) => `/session-summary/${ids.finished}`],
  ];

  it.each(routes)(
    'A11Y-01: %s mostra o aviso de sem internet no topo e o tira quando a conexão volta',
    async (_name, url) => {
      const { data, ids } = await prepare();
      await render(url(ids));
      expect(screen.queryByTestId('offline-notice')).toBeNull();
      await act(async () => data.setOnline(false));
      await settle();
      const notice = screen.getByTestId('offline-notice');
      expect(notice).toHaveProp('accessibilityLabel', OFFLINE_NOTICE);
      expect(notice).toHaveProp('accessibilityLiveRegion', 'polite');
      expect(screen.getByText(OFFLINE_NOTICE)).toBeOnTheScreen();
      // No topo: o primeiro item do conteúdo da tela (a tela da frente é a última na pilha).
      expect(firstInScreen()).toBe('offline-notice');
      await act(async () => data.setOnline(true));
      await settle();
      expect(screen.queryByTestId('offline-notice')).toBeNull();
    },
  );
});
