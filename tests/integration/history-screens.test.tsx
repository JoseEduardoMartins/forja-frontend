import { act, fireEvent, renderRouter, screen } from 'expo-router/testing-library';

import type { LocalContext } from '../../src/data/local/context';
import { createCustomExercisesRepository } from '../../src/data/repositories/custom-exercises';
import { createEnvironmentsRepository } from '../../src/data/repositories/environments';
import { createHealthScreeningsRepository } from '../../src/data/repositories/health-screenings';
import { createPlansRepository } from '../../src/data/repositories/plans';
import { createPreferencesRepository } from '../../src/data/repositories/profile';
import { createSessionEnd } from '../../src/data/repositories/session-end';
import { createSessionsRepository } from '../../src/data/repositories/sessions';
import { CONSENT_VERSION } from '../../src/domain/profile/consent';
import { SCREENING_QUESTIONS, type ScreeningAnswers } from '../../src/domain/profile/screening';
import type { AuthRuntime } from '../../src/features/auth/runtime';
import type { DataRuntime } from '../../src/features/sync/runtime';
import { buildPrescription, exerciseBySlug, muscleId } from '../builders/domain';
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
const PLANK = exerciseBySlug('plank');

/** As séries de um exercício na sessão: repetições, segundos e carga de cada uma. */
type Done = {
  sets: { reps?: number; s?: number; kg?: number; warmup?: boolean }[];
  skip?: boolean;
  pain?: boolean;
};
/** Uma sessão do Treino A, com início e fim; as séries por posição no treino. */
type Past = {
  at: string;
  until: string;
  abandon?: boolean;
  inProgress?: boolean;
  done: (Done | undefined)[];
};

/**
 * Ana com a "Academia" e o Treino A: supino (40 kg), flexão, prancha só com tempo e, com
 * `custom`, a "Elevação de quadril no sofá" dela. Cada `sessions` é um Treino A já feito.
 */
async function open(url: string, options: { sessions?: Past[]; custom?: boolean } = {}) {
  const data = fakeDataRuntime();
  const ids = { sessions: [] as string[], custom: '' };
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
      consent: { version: CONSENT_VERSION, acceptedAt: '2027-01-01T10:00:00.000Z' },
    });
    const gym = createEnvironmentsRepository(ctx).create({
      name: 'Academia',
      type: 'gym',
      isDefault: true,
      equipment: [
        { equipmentId: equipmentId('barbell') },
        { equipmentId: equipmentId('flat-bench') },
      ],
    });
    const plans = createPlansRepository(ctx);
    const a = plans.createManual({ days: 3, environmentId: gym.id }).workouts[0]!;
    plans.addExercise(a.id, BENCH.id, buildPrescription({ loadKg: 40, loadMode: 'total' }));
    plans.addExercise(a.id, PUSH_UP.id, buildPrescription());
    plans.addExercise(
      a.id,
      PLANK.id,
      buildPrescription({ sets: 2, reps: null, seconds: { min: 30, max: 60 } }),
    );
    const custom = createCustomExercisesRepository(ctx);
    if (options.custom) {
      ids.custom = custom.create({
        name: 'Elevação de quadril no sofá',
        instructions: 'Costas no sofá, pés no chão.',
        movementPattern: 'hinge',
        difficulty: 1,
        impact: 'low',
        tracksReps: true,
        tracksTime: false,
        tracksLoad: false,
        loadMode: 'added',
        muscles: [{ muscleGroupId: muscleId('glutes'), role: 'primary' }],
        equipmentIds: [],
        contraindications: [],
      });
      plans.addExercise(a.id, ids.custom, buildPrescription());
    }
    for (const past of options.sessions ?? []) {
      const at = (iso: string): LocalContext => ({ ...ctx, now: () => iso });
      const sessions = createSessionsRepository(at(past.at));
      const session = sessions.start({ workoutId: a.id });
      past.done.forEach((done, position) => {
        const entry = session.exercises[position]!;
        if (!done) return;
        done.sets.forEach((set, i) =>
          sessions.recordSet(
            entry.id,
            i + 1,
            { reps: set.reps ?? null, durationS: set.s ?? null, loadKg: set.kg ?? null },
            { warmup: set.warmup },
          ),
        );
        if (done.skip) sessions.skipExercise(entry.id, true);
        if (done.pain) sessions.setEffort(entry.id, 'hard', true);
      });
      if (past.inProgress) {
        ids.sessions.push(session.id);
        continue;
      }
      if (past.abandon) createSessionsRepository(at(past.until)).abandon(session.id);
      else createSessionEnd(at(past.until)).finish(session.id);
      ids.sessions.push(session.id);
    }
    // Desativado depois de usado: o histórico continua com o nome (EXE-09).
    if (options.custom) custom.remove(ids.custom);
  });
  mockRuntime = (await fakeAuthRuntime({ signedIn: true })).runtime;
  mockData = data.runtime;
  await renderRouter('./app', {
    initialUrl: url.replace('{last}', ids.sessions.at(-1) ?? '').replace('{custom}', ids.custom),
  });
  await screen.findAllByRole('header');
  await settle();
  return ids;
}

const tap = async (testID: string) => {
  await fireEvent.press(screen.getByTestId(testID));
  await settle();
};
const text = (testID: string) => screen.getByTestId(testID);
const label = (testID: string) => screen.getByTestId(testID).props.accessibilityLabel as string;

/** Um treino de 40 min no dia (horário de São Paulo às 18h), com supino e flexão. */
const day = (date: string, bench: number[], kg = 40, extra: Partial<Past> = {}): Past => ({
  at: `${date}T21:00:00.000Z`,
  until: `${date}T21:40:00.000Z`,
  done: [{ sets: bench.map((reps) => ({ reps, kg })) }, { sets: [{ reps: 10 }] }],
  ...extra,
});

describe('histórico nas telas', () => {
  it('A11Y-01: sem sessões, o estado vazio e o calendário do mês de hoje sem marcas', async () => {
    await open('/history');
    expect(screen.getByText('Nenhuma sessão registrada')).toBeTruthy();
    expect(text('calendar-title')).toHaveTextContent('março de 2027');
    expect(text('calendar-count')).toHaveTextContent('Nenhum treino concluído em março de 2027.');
    expect(label('calendar-day-2027-03-10')).toBe('10 de março, quarta-feira');
    expect(screen.queryByTestId('history-more')).toBeNull();
  });

  it('EXE-25: o calendário marca os dias com treino concluído pela data de São Paulo, descartado não', async () => {
    await open('/history', {
      sessions: [
        // 22h30 de 2 de março em São Paulo já é dia 3 em UTC.
        {
          ...day('2027-03-02', [10]),
          at: '2027-03-03T01:30:00.000Z',
          until: '2027-03-03T02:10:00.000Z',
        },
        day('2027-03-05', [10], 40, { abandon: true }),
        day('2027-02-24', [10]),
      ],
    });
    expect(label('calendar-day-2027-03-02')).toBe('2 de março, terça-feira, treino concluído');
    expect(label('calendar-day-2027-03-03')).toBe('3 de março, quarta-feira');
    expect(label('calendar-day-2027-03-05')).toBe('5 de março, sexta-feira');
    expect(text('calendar-count')).toHaveTextContent('1 dia com treino em março de 2027.');
  });

  it('EXE-27: o calendário volta aos meses anteriores e não passa do mês de hoje (decisão 147)', async () => {
    await open('/history', { sessions: [day('2027-02-24', [10]), day('2027-02-26', [10])] });
    expect(text('calendar-next')).toBeDisabled();
    await tap('calendar-previous');
    expect(text('calendar-title')).toHaveTextContent('fevereiro de 2027');
    expect(text('calendar-count')).toHaveTextContent('2 dias com treino em fevereiro de 2027.');
    expect(label('calendar-day-2027-02-24')).toMatch(/treino concluído$/);
    await tap('calendar-next');
    expect(text('calendar-title')).toHaveTextContent('março de 2027');
    await tap('calendar-next');
    expect(text('calendar-title')).toHaveTextContent('março de 2027');
  });

  it('EXE-24: lista da mais recente para a mais antiga, 20 por vez, com o descartado marcado', async () => {
    const dates = Array.from({ length: 21 }, (_, i) => {
      const d = new Date(Date.UTC(2027, 1, 9) + i * 24 * 60 * 60 * 1000);
      return d.toISOString().slice(0, 10);
    });
    const ids = await open('/history', {
      sessions: dates.map((d, i) => day(d, [10], 40, { abandon: i === 20 })),
    });
    const entries = new Set(ids.sessions.map((id) => `history-entry-${id}`));
    const shown = () =>
      screen
        .getAllByTestId(/^history-entry-/)
        .filter((e) => entries.has(e.props.testID))
        .map((e) => e.props.testID as string);
    expect(shown()).toEqual(
      ids.sessions
        .slice(1)
        .reverse()
        .map((id) => `history-entry-${id}`),
    );
    expect(text(`history-entry-${ids.sessions[20]}-abandoned`)).toHaveTextContent('Descartado');
    expect(label(`history-entry-${ids.sessions[20]}`)).toBe(
      'Treino A, 01/03/2027, descartado. Academia · 3 exercícios · 2 séries',
    );
    expect(label(`history-entry-${ids.sessions[19]}`)).toBe(
      'Treino A, 28/02/2027. Academia · 3 exercícios · 2 séries',
    );
    // Toque duplo traz a página seguinte uma vez só.
    await pressTwiceAtOnce(text('history-more'));
    await settle();
    expect(shown()).toEqual([...ids.sessions].reverse().map((id) => `history-entry-${id}`));
    expect(screen.queryByTestId('history-more')).toBeNull();
  });

  it('EXE-27: tocar na sessão abre o detalhe com o resumo e as séries feitas (decisão 148)', async () => {
    const ids = await open('/history', {
      sessions: [
        {
          at: '2027-03-09T21:00:00.000Z',
          until: '2027-03-09T21:42:10.000Z',
          done: [
            {
              sets: [
                { reps: 10, kg: 20, warmup: true },
                { reps: 12, kg: 40 },
                { reps: 10, kg: 40 },
              ],
            },
            { sets: [], skip: true },
            { sets: [{ s: 45 }], pain: true },
          ],
        },
      ],
    });
    await tap(`history-entry-${ids.sessions[0]}`);
    expect(text('detail-workout')).toHaveTextContent('Treino A');
    expect(text('detail-when')).toHaveTextContent('09/03/2027 · Academia');
    expect(text('detail-duration')).toHaveTextContent('Duração: 42 min 10 s');
    expect(text('detail-sets')).toHaveTextContent(
      'Séries concluídas: 3, mais 1 série de aquecimento',
    );
    expect(text('detail-skipped')).toHaveTextContent('1 exercício pulado');
    expect(screen.queryByTestId('detail-abandoned')).toBeNull();
    expect(text('detail-exercise-0-name')).toHaveTextContent('Supino reto com barra');
    expect(text('detail-exercise-0-set-0')).toHaveTextContent('Aquecimento: 10 repetições, 20 kg');
    expect(text('detail-exercise-0-set-1')).toHaveTextContent('Série 1: 12 repetições, 40 kg');
    expect(text('detail-exercise-0-set-2')).toHaveTextContent('Série 2: 10 repetições, 40 kg');
    expect(text('detail-exercise-1-notes')).toHaveTextContent('Pulado');
    expect(text('detail-exercise-2-notes')).toHaveTextContent('Esforço: Pesado · Sentiu dor');
    expect(text('detail-exercise-2-set-0')).toHaveTextContent('Série 1: 45 s');
  });

  it('EXE-27: descartado abre sem resumo e avisa que não conta para a evolução', async () => {
    await open('/history-session/{last}', {
      sessions: [day('2027-03-09', [10], 40, { abandon: true })],
    });
    expect(text('detail-abandoned')).toHaveTextContent(
      'Treino descartado: não conta para a evolução.',
    );
    expect(screen.queryByTestId('detail-totals')).toBeNull();
    expect(text('detail-exercise-0-set-0')).toHaveTextContent('Série 1: 10 repetições, 40 kg');
  });

  it('EXE-09: exercício próprio desativado depois continua no detalhe e na evolução', async () => {
    await open('/history-session/{last}', {
      custom: true,
      sessions: [
        {
          ...day('2027-03-09', [10]),
          done: [undefined, undefined, undefined, { sets: [{ reps: 15 }] }],
        },
      ],
    });
    expect(text('detail-exercise-3-name')).toHaveTextContent('Elevação de quadril no sofá');
    await tap('detail-exercise-3-chart');
    expect(text('evolution-name')).toHaveTextContent('Elevação de quadril no sofá');
    expect(text('evolution-point-0')).toHaveTextContent('09/03/2027: 15 repetições');
  });

  it('A11Y-01: sessão que não existe mostra o erro e volta', async () => {
    await open('/history-session/nao-existe');
    expect(screen.getByText('Treino não encontrado')).toBeTruthy();
    await tap('detail-back');
    expect(text('calendar-title')).toHaveTextContent('março de 2027');
  });

  it('EXE-18: com carga, a maior carga; gráfico e lista em texto da mais recente para a mais antiga', async () => {
    await open('/history-session/{last}', {
      sessions: [
        day('2027-03-01', [10, 10], 40),
        day('2027-03-03', [8], 45),
        day('2027-03-05', [10, 10], 42.5),
        day('2027-03-07', [10], 50, { abandon: true }),
      ],
    });
    await tap('detail-exercise-0-chart');
    expect(text('evolution-name')).toHaveTextContent('Supino reto com barra');
    expect(text('evolution-metric')).toHaveTextContent('Maior carga');
    expect(text('evolution-best')).toHaveTextContent('Melhor: 45 kg');
    expect(screen.getAllByTestId(/^evolution-point-/).map((p) => p.props.children)).toEqual([
      '05/03/2027: 42,5 kg',
      '03/03/2027: 45 kg',
      '01/03/2027: 40 kg',
    ]);
    expect(screen.getAllByTestId(/^chart-dot-/)).toHaveLength(3);
    expect(label('chart')).toBe(
      'Maior carga em 3 sessões: primeira, 40 kg em 01/03/2027; última, 42,5 kg em 05/03/2027; melhor, 45 kg',
    );
    expect(text('chart')).toHaveProp('accessibilityRole', 'image');
    expect(text('chart-max')).toHaveTextContent('45 kg');
    expect(text('chart-min')).toHaveTextContent('40 kg');
  });

  it.each([
    [
      'sem carga, a melhor série',
      1,
      'Melhor série',
      'Melhor: 12 repetições',
      '07/03/2027: 12 repetições',
    ],
    ['só com tempo, o maior tempo', 2, 'Maior tempo', 'Melhor: 1 min', '07/03/2027: 50 s'],
  ])('EXE-18: %s', async (_case, position, metric, best, latest) => {
    const withPlank = (date: string, reps: number, s: number[]): Past => ({
      ...day(date, [10]),
      done: [
        undefined,
        { sets: [{ reps }, { reps: reps - 2 }] },
        { sets: s.map((v) => ({ s: v })) },
      ],
    });
    await open('/history-session/{last}', {
      sessions: [withPlank('2027-03-05', 10, [60, 40]), withPlank('2027-03-07', 12, [50])],
    });
    await tap(`detail-exercise-${position}-chart`);
    expect(text('evolution-metric')).toHaveTextContent(metric);
    expect(text('evolution-best')).toHaveTextContent(best);
    expect(text('evolution-point-0')).toHaveTextContent(latest);
  });

  it('EXE-26: sem sessão concluída com o exercício, a evolução avisa e não desenha nada', async () => {
    await open('/history-session/{last}', {
      sessions: [day('2027-03-09', [10], 40, { abandon: true })],
    });
    await tap('detail-exercise-0-chart');
    expect(screen.getByText('Ainda sem evolução')).toBeTruthy();
    expect(screen.queryByTestId('chart')).toBeNull();
    await tap('evolution-back');
    expect(text('detail-workout')).toHaveTextContent('Treino A');
  });

  it('EXE-26: concluído sem nenhuma série do exercício também não desenha o gráfico', async () => {
    await open('/history-session/{last}', {
      sessions: [
        { ...day('2027-03-09', [10]), done: [{ sets: [], skip: true }, { sets: [{ reps: 10 }] }] },
      ],
    });
    await tap('detail-exercise-0-chart');
    expect(screen.getByText('Ainda sem evolução')).toBeTruthy();
    expect(screen.queryByTestId('chart')).toBeNull();
    expect(screen.queryByTestId('evolution-best')).toBeNull();
  });

  it('EXE-24: a sessão em andamento não abre no histórico (decisão 142)', async () => {
    await open('/history-session/{last}', {
      sessions: [{ ...day('2027-03-10', [10]), inProgress: true }],
    });
    expect(screen.getByText('Treino não encontrado')).toBeTruthy();
    expect(screen.queryByTestId('detail-workout')).toBeNull();
  });
});
