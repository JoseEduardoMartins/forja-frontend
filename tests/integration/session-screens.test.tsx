import { act, fireEvent, renderRouter, screen } from 'expo-router/testing-library';

import type { LocalContext } from '../../src/data/local/context';
import { createEnvironmentsRepository } from '../../src/data/repositories/environments';
import { createHealthScreeningsRepository } from '../../src/data/repositories/health-screenings';
import { createPlansRepository } from '../../src/data/repositories/plans';
import { createPreferencesRepository } from '../../src/data/repositories/profile';
import { createSessionsRepository } from '../../src/data/repositories/sessions';
import { pendingItems } from '../../src/data/sync/outbox';
import { CONSENT_VERSION } from '../../src/domain/profile/consent';
import { SCREENING_QUESTIONS, type ScreeningAnswers } from '../../src/domain/profile/screening';
import type { AuthRuntime } from '../../src/features/auth/runtime';
import type { SessionDevice } from '../../src/features/session/device';
import { resetSessionTimers } from '../../src/features/session/timers';
import type { DataRuntime } from '../../src/features/sync/runtime';
import { buildPrescription, exerciseBySlug } from '../builders/domain';
import { equipmentId } from '../builders/local-context';
import { pressTwiceAtOnce } from '../support/double-press';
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
const SQUAT = exerciseBySlug('barbell-back-squat');
const PUSH_UP = exerciseBySlug('push-up');
const WALL_SIT = exerciseBySlug('wall-sit');
const PLANK = exerciseBySlug('plank');

type Day = 'a' | 'b' | 'c';

/**
 * Ana com a "Academia" e um plano de três dias. A: agachamento com barra (3 × 8–12, 40 kg,
 * descanso de 90 s) e flexão (2 × 8–12, 60 s). B: cadeira na parede (2 × 30–45 s, 60 s). C:
 * prancha (2 × 4–6 repetições de 20–30 s, 60 s). A sessão do dia escolhido já começou.
 */
async function open(
  day: Day,
  options: {
    permission?: 'granted' | 'denied';
    before?: (ctx: LocalContext, ids: Record<Day, string>) => void;
  } = {},
) {
  const data = fakeDataRuntime();
  const ids: Record<Day, string> = { a: '', b: '', c: '' };
  let sessionId = '';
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
    const gym = createEnvironmentsRepository(ctx).create({
      name: 'Academia',
      type: 'gym',
      isDefault: true,
      equipment: ['barbell', 'squat-rack', 'mat'].map((slug) => ({
        equipmentId: equipmentId(slug),
      })),
    }).id;
    const plans = createPlansRepository(ctx);
    const [a, b, c] = plans.createManual({ days: 3, environmentId: gym }).workouts;
    Object.assign(ids, { a: a!.id, b: b!.id, c: c!.id });
    plans.addExercise(a!.id, SQUAT.id, buildPrescription({ loadKg: 40, loadMode: 'total' }));
    plans.addExercise(a!.id, PUSH_UP.id, buildPrescription({ sets: 2, restSeconds: 60 }));
    plans.addExercise(
      b!.id,
      WALL_SIT.id,
      buildPrescription({ sets: 2, reps: null, seconds: { min: 30, max: 45 }, restSeconds: 60 }),
    );
    plans.addExercise(
      c!.id,
      PLANK.id,
      buildPrescription({
        sets: 2,
        reps: { min: 4, max: 6 },
        seconds: { min: 20, max: 30 },
        restSeconds: 60,
      }),
    );
    options.before?.(ctx, ids);
    sessionId = createSessionsRepository(ctx).start({ workoutId: ids[day] }).id;
  });
  const device = fakeSessionDevice({ permission: options.permission });
  mockDevice = device.device;
  mockRuntime = (await fakeAuthRuntime({ signedIn: true })).runtime;
  mockData = data.runtime;
  await renderRouter('./app', { initialUrl: `/session/${sessionId}` });
  await screen.findAllByRole('header');
  await settle();
  const ctx = () => ({
    db: data.files.get(ANA.id)!.db,
    userId: ANA.id,
    now: () => '2027-03-10T12:00:00.000Z',
    newId: () => '',
  });
  return {
    sessionId,
    calls: device.calls,
    db: () => data.files.get(ANA.id)!.db,
    session: () => createSessionsRepository(ctx()).get(sessionId)!,
    /** O tempo anda no relógio dos testes. */
    async wait(seconds: number) {
      await act(() => data.timers.advance(seconds * 1000));
      await settle();
    },
  };
}

const tap = async (testID: string) => {
  await fireEvent.press(screen.getByTestId(testID));
  await settle();
};
const type = async (testID: string, text: string) => {
  await fireEvent.changeText(screen.getByTestId(testID), text);
  await settle();
};
const value = (testID: string) => screen.getByTestId(testID).props.value as string;
const sets = (app: Awaited<ReturnType<typeof open>>, i = 0) => app.session().exercises[i]!.sets;

afterEach(() => resetSessionTimers());

describe('campos da série', () => {
  it('EXE-01: agachamento com barra: repetições e carga, sem tempo', async () => {
    await open('a');
    expect(screen.getByTestId('set-reps')).toBeTruthy();
    expect(screen.getByLabelText('Carga (kg)')).toBeTruthy();
    expect(screen.queryByTestId('set-durationS')).toBeNull();
    expect(screen.queryByTestId('set-timer-start')).toBeNull();
    expect(screen.queryByTestId('set-counter-start')).toBeNull();
  });

  it('EXE-01: cadeira na parede: só o tempo, com cronômetro', async () => {
    await open('b');
    expect(screen.getByLabelText('Tempo (segundos)')).toBeTruthy();
    expect(screen.queryByTestId('set-reps')).toBeNull();
    expect(screen.queryByTestId('set-loadKg')).toBeNull();
    expect(screen.getByTestId('set-timer-start')).toBeTruthy();
  });

  it('EXE-01: prancha: repetições e segundos por repetição, com contador', async () => {
    await open('c');
    expect(screen.getByTestId('set-reps')).toBeTruthy();
    expect(screen.getByLabelText('Segundos por repetição')).toBeTruthy();
    expect(screen.queryByTestId('set-loadKg')).toBeNull();
    expect(screen.getByTestId('set-counter-start')).toBeTruthy();
  });

  it('EXE-01: menos e mais têm rótulo para o leitor de tela e mudam o valor', async () => {
    await open('a');
    expect(screen.getByLabelText('Mais 1 repetição')).toBeTruthy();
    expect(screen.getByLabelText('Menos 1 kg')).toBeTruthy();
    await tap('set-reps-plus');
    await tap('set-loadKg-minus');
    expect(value('set-reps')).toBe('9');
    expect(value('set-loadKg')).toBe('39');
  });
});

describe('preenchimento (decisão 112)', () => {
  it('EXE-11: a primeira série vem com a meta: mínimo da faixa e carga-alvo', async () => {
    await open('a');
    expect(value('set-reps')).toBe('8');
    expect(value('set-loadKg')).toBe('40');
  });

  it('EXE-11: a série seguinte vem com a última feita nesta sessão', async () => {
    await open('a');
    await type('set-reps', '10');
    await type('set-loadKg', '42,5');
    await tap('set-done');
    await tap('session-rest-skip');
    expect(value('set-reps')).toBe('10');
    expect(value('set-loadKg')).toBe('42,5');
  });

  it('EXE-11: sem série nesta sessão, vem a última da sessão anterior', async () => {
    await open('a', {
      before: (ctx, ids) => {
        const sessions = createSessionsRepository(ctx);
        const past = sessions.start({ workoutId: ids.a });
        const squat = sessions.get(past.id)!.exercises[0]!;
        sessions.recordSet(squat.id, 1, { reps: 12, durationS: null, loadKg: 45 });
        sessions.finish(past.id);
      },
    });
    expect(value('set-reps')).toBe('12');
    expect(value('set-loadKg')).toBe('45');
  });
});

describe('registrar a série', () => {
  it('EXE-02: concluir grava a série na hora, na fila de envio, e mostra na lista', async () => {
    const app = await open('a');
    const queued = pendingItems(app.db(), 1000).length;
    await type('set-reps', '10');
    await tap('set-done');
    expect(sets(app)).toMatchObject([
      { setNumber: 1, isWarmup: false, reps: 10, durationS: null, loadKg: 40 },
    ]);
    const sent = pendingItems(app.db(), 1000).slice(queued);
    expect(sent.filter((i) => i.tableName === 'session_sets')).toHaveLength(1);
    expect(screen.getByTestId('session-exercise-0-count')).toHaveTextContent('1 de 3 séries');
    expect(screen.getByTestId(`session-set-${sets(app)[0]!.id}`)).toHaveTextContent(
      'Série 1: 10 repetições, 40 kg',
    );
    expect(screen.getByTestId('session-current-set')).toHaveTextContent('Série 2 de 3');
  });

  it('EXE-13: toque duplo em "Concluir série" grava uma série e um descanso', async () => {
    const app = await open('a');
    const queued = pendingItems(app.db(), 1000).length;
    await pressTwiceAtOnce(screen.getByTestId('set-done'));
    await settle();
    expect(sets(app)).toHaveLength(1);
    const sent = pendingItems(app.db(), 1000).slice(queued);
    expect(sent.filter((i) => i.tableName === 'session_sets')).toHaveLength(1);
    expect(app.calls.scheduled.size).toBe(1);
    expect(app.calls.cancelled).toEqual([]);
  });

  it('EXE-01: campo vazio ou inválido não grava e diz o que corrigir', async () => {
    const app = await open('a');
    await type('set-reps', '');
    await tap('set-done');
    expect(screen.getByTestId('set-error')).toHaveTextContent('Preencha as repetições.');
    await type('set-reps', '8,5');
    await tap('set-done');
    expect(screen.getByTestId('set-error')).toHaveTextContent(
      'Informe as repetições como um número inteiro de 0 a 1.000.',
    );
    await type('set-reps', '8');
    await type('set-loadKg', '1001');
    await tap('set-done');
    expect(screen.getByTestId('set-error')).toHaveTextContent(
      'Informe a carga de 0 a 1.000 kg, com até duas casas decimais.',
    );
    expect(sets(app)).toEqual([]);
  });

  it('EXE-22: a série de aquecimento fica marcada e fora da contagem', async () => {
    const app = await open('a');
    await type('set-loadKg', '20');
    await tap('set-warmup');
    expect(sets(app)).toMatchObject([{ setNumber: 1, isWarmup: true, loadKg: 20 }]);
    expect(screen.getByTestId(`session-set-${sets(app)[0]!.id}`)).toHaveTextContent(
      'Aquecimento: 8 repetições, 20 kg',
    );
    expect(screen.getByTestId('session-exercise-0-count')).toHaveTextContent('0 de 3 séries');
    await tap('session-rest-skip');
    expect(screen.getByTestId('session-current-set')).toHaveTextContent('Série 1 de 3');
    // O aquecimento não vira a série de referência: a primeira volta para a meta.
    expect(value('set-loadKg')).toBe('40');
    await tap('set-done');
    expect(sets(app).map((s) => [s.setNumber, s.isWarmup])).toEqual([
      [1, true],
      [2, false],
    ]);
    expect(screen.getByTestId(`session-set-${sets(app)[1]!.id}`)).toHaveTextContent(
      'Série 1: 8 repetições, 40 kg',
    );
  });

  it('EXE-22: o aquecimento não encerra o exercício antes de todas as séries', async () => {
    const app = await open('b');
    await tap('set-warmup');
    await tap('session-rest-skip');
    await tap('set-done');
    expect(screen.queryByTestId('session-all-done')).toBeNull();
    expect(screen.getByTestId('session-current-set')).toHaveTextContent('Série 2 de 2');
    expect(sets(app).filter((s) => !s.isWarmup)).toHaveLength(1);
  });
});

describe('descanso (decisão 114)', () => {
  it('EXE-12: concluir a série inicia o descanso do exercício, com o aviso agendado', async () => {
    const app = await open('a');
    await tap('set-done');
    expect(screen.getByTestId('session-rest-remaining')).toHaveTextContent('1:30');
    expect(screen.getByLabelText('Faltam 1 min 30 s de descanso')).toBeTruthy();
    expect([...app.calls.scheduled.values()]).toEqual([90]);
    await app.wait(30);
    expect(screen.getByTestId('session-rest-remaining')).toHaveTextContent('1:00');
  });

  it('EXE-12: +15 s soma ao que falta e reagenda o aviso', async () => {
    const app = await open('a');
    await tap('set-done');
    await app.wait(30);
    await tap('session-rest-add');
    expect(screen.getByTestId('session-rest-remaining')).toHaveTextContent('1:15');
    expect(app.calls.cancelled).toEqual(['aviso-1']);
    expect([...app.calls.scheduled.entries()]).toEqual([['aviso-2', 75]]);
  });

  it('EXE-12: pular encerra o descanso e cancela o aviso, sem vibrar', async () => {
    const app = await open('a');
    await tap('set-done');
    await tap('session-rest-skip');
    expect(screen.queryByTestId('session-rest')).toBeNull();
    expect(app.calls.cancelled).toEqual(['aviso-1']);
    expect(app.calls.vibrations).toBe(0);
    expect(screen.queryByTestId('session-rest-ended')).toBeNull();
  });

  it('EXE-12: ao chegar a zero, vibra e avisa na tela até a próxima série', async () => {
    const app = await open('a');
    await tap('set-done');
    await app.wait(89);
    expect(app.calls.vibrations).toBe(0);
    await app.wait(1);
    expect(app.calls.vibrations).toBe(1);
    expect(screen.queryByTestId('session-rest')).toBeNull();
    expect(screen.getByTestId('session-rest-ended')).toHaveTextContent(
      'Descanso encerrado. Hora da próxima série.',
    );
    await app.wait(60);
    expect(app.calls.vibrations).toBe(1);
    await tap('set-done');
    expect(screen.queryByTestId('session-rest-ended')).toBeNull();
  });

  it('EXE-12: a permissão do aviso é pedida no primeiro descanso, uma vez (decisão 114)', async () => {
    const app = await open('a');
    expect(app.calls.permissionRequests).toBe(0);
    await tap('set-done');
    await tap('session-rest-skip');
    await tap('set-done');
    expect(app.calls.permissionRequests).toBe(1);
  });

  it('EXE-12: sem permissão, não agenda aviso, mas o descanso corre e vibra (decisão 114)', async () => {
    const app = await open('a', { permission: 'denied' });
    await tap('set-done');
    expect(app.calls.scheduled.size).toBe(0);
    await app.wait(90);
    expect(app.calls.vibrations).toBe(1);
    expect(screen.getByTestId('session-rest-ended')).toBeTruthy();
  });

  it('EXE-12: a última série do treino não tem descanso (decisão 114)', async () => {
    const app = await open('b');
    await tap('set-done');
    await tap('session-rest-skip');
    await tap('set-done');
    expect(screen.queryByTestId('session-rest')).toBeNull();
    expect(screen.getByTestId('session-all-done')).toHaveTextContent('Todas as séries feitas.');
    expect(screen.queryByTestId('set-editor')).toBeNull();
    expect(app.calls.scheduled.size).toBe(0);
  });

  it('EXE-12: o descanso entre exercícios usa o descanso do exercício que terminou (decisão 114)', async () => {
    const app = await open('a');
    for (let i = 0; i < 3; i++) {
      await tap('set-done');
      if (i < 2) await tap('session-rest-skip');
    }
    expect(screen.getByTestId('session-rest-remaining')).toHaveTextContent('1:30');
    await tap('session-rest-skip');
    expect(screen.getByTestId('session-exercise-1')).toHaveTextContent(new RegExp(PUSH_UP.name));
    expect(screen.getByTestId('session-current-set')).toHaveTextContent('Série 1 de 2');
    await tap('set-done');
    expect(screen.getByTestId('session-rest-remaining')).toHaveTextContent('1:00');
    expect(sets(app, 1)).toHaveLength(1);
  });
});

describe('cronômetros (decisão 113)', () => {
  it('EXE-04: a contagem regressiva parte do tempo preenchido, pausa e retoma', async () => {
    const app = await open('b');
    expect(value('set-durationS')).toBe('30');
    await tap('set-timer-start');
    expect(screen.getByTestId('set-timer-remaining')).toHaveTextContent('0:30');
    expect(screen.queryByTestId('set-done')).toBeNull();
    await app.wait(10);
    expect(screen.getByTestId('set-timer-remaining')).toHaveTextContent('0:20');
    await tap('set-timer-toggle');
    await app.wait(10);
    expect(screen.getByTestId('set-timer-remaining')).toHaveTextContent('0:20');
    await tap('set-timer-toggle');
    await app.wait(5);
    expect(screen.getByTestId('set-timer-remaining')).toHaveTextContent('0:15');
  });

  it('EXE-04: concluir antes grava o tempo feito (decisão 113)', async () => {
    const app = await open('b');
    await tap('set-timer-start');
    await app.wait(12);
    await tap('set-timer-done');
    expect(sets(app)).toMatchObject([{ reps: null, durationS: 12, loadKg: null }]);
    expect(app.calls.vibrations).toBe(0);
    expect(screen.getByTestId('session-rest-remaining')).toHaveTextContent('1:00');
  });

  it('EXE-04: ao zerar, vibra e grava a meta preenchida (decisão 113)', async () => {
    const app = await open('b');
    await type('set-durationS', '40');
    await tap('set-timer-start');
    await app.wait(39);
    expect(sets(app)).toEqual([]);
    await app.wait(1);
    expect(app.calls.vibrations).toBe(1);
    expect(sets(app)).toMatchObject([{ durationS: 40 }]);
    expect(screen.getByTestId('session-rest')).toBeTruthy();
    expect(screen.queryByTestId('set-timer')).toBeNull();
  });

  it('EXE-04: o contador sobe uma repetição a cada intervalo e grava o tempo por repetição (decisão 113)', async () => {
    const app = await open('c');
    expect(value('set-durationS')).toBe('20');
    await tap('set-counter-start');
    expect(screen.getByTestId('set-counter-reps')).toHaveTextContent('0 repetições');
    await app.wait(20);
    expect(screen.getByTestId('set-counter-reps')).toHaveTextContent('1 repetição');
    await app.wait(45);
    expect(screen.getByTestId('set-counter-reps')).toHaveTextContent('3 repetições');
    await tap('set-counter-done');
    expect(sets(app)).toMatchObject([{ reps: 3, durationS: 20, loadKg: null }]);
    expect(screen.getByTestId(`session-set-${sets(app)[0]!.id}`)).toHaveTextContent(
      'Série 1: 3 repetições de 20 s',
    );
  });

  it('EXE-04: cronômetro sem tempo preenchido não começa (decisão 113)', async () => {
    await open('b');
    await type('set-durationS', '');
    await tap('set-timer-start');
    expect(screen.getByTestId('set-error')).toHaveTextContent('Preencha o tempo.');
    expect(screen.queryByTestId('set-timer')).toBeNull();
  });
});

describe('sair e voltar (decisão 115)', () => {
  it('EXE-15: ir a Hoje e continuar mantém o descanso que corria', async () => {
    const app = await open('a');
    await tap('set-done');
    await app.wait(20);
    await tap('session-back');
    await tap('session-continue');
    expect(screen.getByTestId('session-rest-remaining')).toHaveTextContent('1:10');
  });

  it('EXE-02: com o app fechado de vez, volta na próxima série, sem o descanso (decisão 115)', async () => {
    const app = await open('a');
    await tap('set-done');
    expect(screen.getByTestId('session-rest')).toBeTruthy();
    // O app fechado de vez perde o que estava só na memória.
    await act(async () => resetSessionTimers());
    await settle();
    expect(screen.queryByTestId('session-rest')).toBeNull();
    expect(screen.getByTestId('session-current-set')).toHaveTextContent('Série 2 de 3');
    expect(sets(app)).toHaveLength(1);
  });
});
