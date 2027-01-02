import { act, fireEvent, renderRouter, screen, within } from 'expo-router/testing-library';

import type { LocalContext } from '../../src/data/local/context';
import { createEnvironmentsRepository } from '../../src/data/repositories/environments';
import { createHealthScreeningsRepository } from '../../src/data/repositories/health-screenings';
import { createPlansRepository } from '../../src/data/repositories/plans';
import { createPreferencesRepository } from '../../src/data/repositories/profile';
import { createSessionEnd } from '../../src/data/repositories/session-end';
import { createSessionsRepository } from '../../src/data/repositories/sessions';
import { createSuggestionsRepository } from '../../src/data/repositories/suggestions';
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
const BENCH = exerciseBySlug('barbell-bench-press');
const PUSH_UP = exerciseBySlug('push-up');
const FEET_UP = exerciseBySlug('feet-elevated-push-up');

type Done = { reps: number[]; loadKg?: number; pain?: boolean };
type Past = { at: string; until: string; bench?: Done; pushUp?: Done };

/**
 * Ana com a "Academia" (barra e banco; `loads` dá os pesos que existem) e um plano de três dias:
 * no Treino A, supino (3 × 8–12, 40 kg) e flexão (3 × `pushUpReps`). `sessions` são treinos A já
 * concluídos, com início e fim dados, cada um criando as suas sugestões.
 */
async function open(
  url: string,
  options: { sessions?: Past[]; loads?: number[]; pushUpReps?: { min: number; max: number } } = {},
) {
  const data = fakeDataRuntime();
  const ids = { a: '', bench: '', pushUp: '', sessions: [] as string[] };
  data.seed(ANA.id, (ctx) => {
    createPreferencesRepository(ctx).save({
      goal: 'strength',
      daysPerWeek: 3,
      sessionMinutes: 45,
      trainingStyle: 'weights',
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
      equipment: [
        { equipmentId: equipmentId('barbell'), availableLoadsKg: options.loads },
        { equipmentId: equipmentId('flat-bench') },
      ],
    });
    const plans = createPlansRepository(ctx);
    const a = plans.createManual({ days: 3, environmentId: gym.id }).workouts[0]!;
    ids.a = a.id;
    ids.bench = plans.addExercise(
      a.id,
      BENCH.id,
      buildPrescription({ loadKg: 40, loadMode: 'total' }),
    ).id;
    ids.pushUp = plans.addExercise(
      a.id,
      PUSH_UP.id,
      buildPrescription({ reps: options.pushUpReps ?? { min: 8, max: 12 } }),
    ).id;
    for (const past of options.sessions ?? []) {
      const at = (iso: string): LocalContext => ({ ...ctx, now: () => iso });
      const sessions = createSessionsRepository(at(past.at));
      const session = sessions.start({ workoutId: a.id });
      const record = (entryId: string, done: Done | undefined) => {
        if (!done) return;
        done.reps.forEach((reps, i) =>
          sessions.recordSet(entryId, i + 1, {
            reps,
            durationS: null,
            loadKg: done.loadKg ?? null,
          }),
        );
        if (done.pain) sessions.setEffort(entryId, null, true);
      };
      record(session.exercises[0]!.id, past.bench);
      record(session.exercises[1]!.id, past.pushUp);
      createSessionEnd(at(past.until)).finish(session.id);
      ids.sessions.push(session.id);
    }
  });
  mockRuntime = (await fakeAuthRuntime({ signedIn: true })).runtime;
  mockData = data.runtime;
  await renderRouter('./app', { initialUrl: url.replace('{last}', ids.sessions.at(-1) ?? '') });
  await screen.findAllByRole('header');
  await settle();
  const ctx = (): LocalContext => ({
    db: data.files.get(ANA.id)!.db,
    userId: ANA.id,
    now: () => '2027-03-10T12:00:00.000Z',
    newId: () => `outro-${Math.random()}`,
  });
  const plan = () => createPlansRepository(ctx()).active()!.workouts[0]!.exercises;
  return {
    ids,
    plan,
    bench: () => plan().find((e) => e.id === ids.bench)!,
    plans: () => createPlansRepository(ctx()),
    suggestions: () => createSuggestionsRepository(ctx()),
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

/** 3 × 12 com 40 kg no supino: a sugestão é subir para 42,5 kg. Flexão 3 × 10: manter. */
const AT_MAX: Past = {
  at: '2027-03-09T18:00:00.000Z',
  until: '2027-03-09T18:42:10.000Z',
  bench: { reps: [12, 12, 12], loadKg: 40 },
  pushUp: { reps: [10, 10, 10] },
};
const benchCard = (app: Awaited<ReturnType<typeof open>>) =>
  `suggestion-${
    app
      .suggestions()
      .pending()
      .find((s) => s.workoutExerciseId === app.ids.bench)!.id
  }`;

describe('resumo ao concluir (EXE-19, decisão 136)', () => {
  it('EXE-19: mostra duração, séries concluídas e, na primeira vez, nenhum recorde', async () => {
    await open('/session-summary/{last}', { sessions: [AT_MAX] });
    expect(screen.getByTestId('summary-duration')).toHaveTextContent('Duração: 42 min 10 s');
    expect(screen.getByTestId('summary-sets')).toHaveTextContent('Séries concluídas: 6');
    expect(screen.getByTestId('summary-no-records')).toHaveTextContent('Nenhum recorde desta vez.');
  });

  it('EXE-19: mostra o recorde com o valor de antes', async () => {
    await open('/session-summary/{last}', {
      sessions: [
        AT_MAX,
        {
          at: '2027-03-10T08:00:00.000Z',
          until: '2027-03-10T08:40:00.000Z',
          bench: { reps: [8, 8, 8], loadKg: 42.5 },
        },
      ],
    });
    expect(screen.getByTestId('summary-record-0')).toHaveTextContent(
      'Supino reto com barra: maior carga, 42,5 kg (antes, 40 kg)',
    );
  });

  it('PRO-49: o resumo mostra também "manter", com o motivo e sem botões (decisão 130)', async () => {
    const app = await open('/session-summary/{last}', { sessions: [AT_MAX] });
    const maintain = app
      .suggestions()
      .forSession(app.ids.sessions[0]!)
      .find((s) => s.action === 'maintain')!;
    const card = screen.getByTestId(`suggestion-${maintain.id}`);
    expect(within(card).getByTestId(`suggestion-${maintain.id}-title`)).toHaveTextContent(
      'Flexão: Manter',
    );
    expect(within(card).getByTestId(`suggestion-${maintain.id}-message`)).toHaveTextContent(
      /^Você está dentro da faixa\./,
    );
    expect(within(card).queryAllByRole('button')).toEqual([]);
  });

  it('EXE-19: "Fechar" volta para Hoje (decisão 136)', async () => {
    await open('/session-summary/{last}', { sessions: [AT_MAX] });
    await tap('summary-close');
    expect(screen.getByTestId('next-workout-name')).toBeTruthy();
  });
});

describe('sugestões em Hoje (decisões 130 a 135)', () => {
  it('PRO-49, A11Y-02: Hoje mostra só as que mudam algo, com a ação em palavra e o motivo', async () => {
    const app = await open('/', { sessions: [AT_MAX] });
    const list = screen.getByTestId('today-suggestions');
    const id = benchCard(app);
    expect(within(list).getAllByTestId(/-title$/)).toHaveLength(1);
    expect(screen.getByTestId(`${id}-title`)).toHaveTextContent('Supino reto com barra: Aumentar');
    expect(screen.getByTestId(`${id}-message`)).toHaveTextContent(
      'Você completou 12 repetições em todas as séries. Tente 42,5 kg no próximo treino, começando com 8 repetições.',
    );
  });

  it('A11Y-02: a redução também vem em palavra, não só na cor', async () => {
    const below: Done = { reps: [6, 6, 6], loadKg: 40 };
    const app = await open('/', {
      sessions: [
        { at: '2027-03-07T18:00:00.000Z', until: '2027-03-07T18:40:00.000Z', bench: below },
        { at: '2027-03-09T18:00:00.000Z', until: '2027-03-09T18:40:00.000Z', bench: below },
      ],
    });
    expect(screen.getByTestId(`${benchCard(app)}-title`)).toHaveTextContent(
      'Supino reto com barra: Reduzir',
    );
  });

  it('PRO-55: Aceitar atualiza o treino e avisa (decisão 132)', async () => {
    const app = await open('/', { sessions: [AT_MAX] });
    await tap(`${benchCard(app)}-accept`);
    expect(app.bench().targetLoadKg).toBe(42.5);
    expect(screen.getByTestId('today-suggestions-notice')).toHaveTextContent(
      'Treino atualizado: Supino reto com barra.',
    );
  });

  it('PRO-55: toque duplo em Aceitar aplica uma vez só (decisão 132)', async () => {
    const app = await open('/', { sessions: [AT_MAX] });
    await pressTwiceAtOnce(screen.getByTestId(`${benchCard(app)}-accept`));
    await settle();
    expect(app.bench().targetLoadKg).toBe(42.5);
    expect(screen.queryByTestId('today-suggestions-notice')).toHaveTextContent(
      /^(Treino atualizado|O treino já estava assim): Supino reto com barra\.$/,
    );
  });

  it('PRO-29: Ignorar tira a sugestão de Hoje e não muda o treino', async () => {
    const app = await open('/', { sessions: [AT_MAX] });
    const id = benchCard(app);
    await tap(`${id}-dismiss`);
    expect(screen.queryByTestId(id)).toBeNull();
    expect(app.bench().targetLoadKg).toBe(40);
  });

  it('PRO-45: "Ajustar valor" começa no sugerido, recusa o que não serve e aplica o escolhido', async () => {
    const app = await open('/', { sessions: [AT_MAX] });
    const id = benchCard(app);
    await tap(`${id}-adjust-open`);
    expect(screen.getByTestId(`${id}-value`).props.value).toBe('42,5');
    await type(`${id}-value`, '41');
    await tap(`${id}-apply`);
    expect(screen.getByTestId(`${id}-error`)).toHaveTextContent('Use múltiplos de 2,5 kg.');
    expect(app.bench().targetLoadKg).toBe(40);

    await type(`${id}-value`, '47,5');
    await tap(`${id}-apply`);
    expect(app.bench().targetLoadKg).toBe(47.5);
    expect(screen.getByTestId('today-suggestions-notice')).toHaveTextContent(
      'Treino atualizado: Supino reto com barra.',
    );
  });

  it('PRO-56: com os pesos do ambiente informados, "Ajustar valor" mostra só esses (decisão 134)', async () => {
    const app = await open('/', { sessions: [AT_MAX], loads: [20, 40, 42.5, 45] });
    const id = benchCard(app);
    await tap(`${id}-adjust-open`);
    expect(
      within(screen.getByTestId(`${id}-adjust`))
        .getAllByRole('button')
        .map((b) => b.props.accessibilityLabel),
    ).toEqual(['20 kg', '40 kg', '42,5 kg', '45 kg', 'Cancelar']);
    await tap(`${id}-load-45`);
    expect(app.bench().targetLoadKg).toBe(45);
  });

  it('PRO-52: com o treino mudado, Aceitar avisa e não muda nada (decisão 133)', async () => {
    const app = await open('/', { sessions: [AT_MAX] });
    const id = benchCard(app);
    app.plans().updateExercise(app.ids.bench, {
      prescription: buildPrescription({ loadKg: 50, loadMode: 'total' }),
    });
    await tap(`${id}-accept`);
    expect(screen.getByTestId('today-suggestions-notice')).toHaveTextContent(
      'O treino mudou desde esta sugestão. Confira Supino reto com barra em Meu treino.',
    );
    expect(screen.queryByTestId(id)).toBeNull();
    expect(app.bench().targetLoadKg).toBe(50);
  });

  it('PRO-44: a variação tem Aceitar e Ignorar, sem "Ajustar valor"', async () => {
    const app = await open('/', {
      pushUpReps: { min: 18, max: 20 },
      sessions: [{ ...AT_MAX, bench: undefined, pushUp: { reps: [20, 20, 20] } }],
    });
    const variation = app.suggestions().pending()[0]!;
    const id = `suggestion-${variation.id}`;
    expect(screen.getByTestId(`${id}-title`)).toHaveTextContent('Flexão: Variação mais difícil');
    expect(screen.queryByTestId(`${id}-adjust-open`)).toBeNull();
    await tap(`${id}-accept`);
    expect(app.plan().find((e) => e.id === app.ids.pushUp)!.exerciseId).toBe(FEET_UP.id);
  });

  it('PRO-57: cancelar a troca em Meu treino deixa a sugestão de dor pendente (decisão 145)', async () => {
    const app = await open('/', {
      sessions: [{ ...AT_MAX, bench: { reps: [12, 12, 12], loadKg: 40, pain: true } }],
    });
    const id = benchCard(app);
    await tap(`${id}-swap`);
    await tap('swap-cancel');
    expect(app.bench().exerciseId).toBe(BENCH.id);
    expect(
      app
        .suggestions()
        .pending()
        .map((s) => s.action),
    ).toContain('swap');
  });

  it('PRO-54: dor mostra "Trocar no treino" e "Ignorar"; a troca em Meu treino marca como aceita', async () => {
    const app = await open('/', {
      sessions: [{ ...AT_MAX, bench: { reps: [12, 12, 12], loadKg: 40, pain: true } }],
    });
    const id = benchCard(app);
    expect(screen.getByTestId(`${id}-title`)).toHaveTextContent(
      'Supino reto com barra: Trocar por dor',
    );
    expect(screen.getByTestId(`${id}-message`)).toHaveTextContent(
      /Se a dor continuar, pare e procure um profissional de saúde\.$/,
    );
    expect(screen.queryByTestId(`${id}-accept`)).toBeNull();
    expect(screen.queryByTestId(`${id}-adjust-open`)).toBeNull();
    expect(screen.getByTestId(`${id}-dismiss`)).toBeTruthy();

    await tap(`${id}-swap`);
    expect(screen.getByTestId('swap-proposal')).toBeTruthy();
    await tap('swap-apply');
    expect(app.bench().exerciseId).not.toBe(BENCH.id);
    expect(
      app
        .suggestions()
        .pending()
        .map((s) => s.action),
    ).not.toContain('swap');
  });
});
