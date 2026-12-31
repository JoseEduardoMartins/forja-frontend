import { router } from 'expo-router';
import { act, fireEvent, renderRouter, screen, within } from 'expo-router/testing-library';

import { createEnvironmentsRepository } from '../../src/data/repositories/environments';
import { createExercisePreferencesRepository } from '../../src/data/repositories/exercise-preferences';
import { createHealthScreeningsRepository } from '../../src/data/repositories/health-screenings';
import {
  type BodyArea,
  createLimitationsRepository,
} from '../../src/data/repositories/limitations';
import { createPlansRepository } from '../../src/data/repositories/plans';
import { createPreferencesRepository } from '../../src/data/repositories/profile';
import { pendingItems } from '../../src/data/sync/outbox';
import { CONSENT_VERSION } from '../../src/domain/profile/consent';
import { SCREENING_QUESTIONS, type ScreeningAnswers } from '../../src/domain/profile/screening';
import { formatPrescription } from '../../src/domain/tracking/format';
import { PRESCRIPTION_MESSAGES } from '../../src/domain/workout/edit';
import type { AuthRuntime } from '../../src/features/auth/runtime';
import type { DataRuntime } from '../../src/features/sync/runtime';
import { UNDO_MS } from '../../src/features/workouts/MyWorkoutScreen';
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
const PUSH_UP = exerciseBySlug('push-up');
const SQUAT = exerciseBySlug('bodyweight-squat');
const PLANK = exerciseBySlug('plank');
const DIP = exerciseBySlug('bench-dip');

/**
 * Ana com o questionário feito, a "Casa" (colchonete e cadeira confirmada) e um plano manual de um
 * dia com os exercícios dados, na ordem.
 */
async function open({
  exercises = [PUSH_UP.id, SQUAT.id, PLANK.id],
  blocked = [] as string[],
  limitations = [] as BodyArea[],
} = {}) {
  const data = fakeDataRuntime();
  const ids: string[] = [];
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
    const home = createEnvironmentsRepository(ctx).create({
      name: 'Casa',
      type: 'home',
      isDefault: true,
      equipment: [
        { equipmentId: equipmentId('mat') },
        { equipmentId: equipmentId('chair'), safetyConfirmedAt: '2027-03-01T10:00:00.000Z' },
      ],
    });
    const plans = createPlansRepository(ctx);
    const day = plans.createManual({ days: 1, environmentId: home.id }).workouts[0]!;
    for (const id of exercises) ids.push(plans.addExercise(day.id, id, buildPrescription()).id);
    for (const id of blocked) createExercisePreferencesRepository(ctx).set(id, 'blocked');
    createLimitationsRepository(ctx).replace(limitations.map((bodyArea) => ({ bodyArea })));
  });
  mockRuntime = (await fakeAuthRuntime({ signedIn: true })).runtime;
  mockData = data.runtime;
  await renderRouter('./app', { initialUrl: '/workout' });
  await screen.findAllByRole('header');
  await settle();
  const db = () => data.files.get(ANA.id)!.db;
  const plans = () =>
    createPlansRepository({ db: db(), userId: ANA.id, now: () => '', newId: () => '' });
  return {
    data,
    ids,
    db,
    rows: () => plans().active()!.workouts[0]!.exercises,
    /** Os nomes na ordem da tela. */
    shown: () =>
      screen
        .queryAllByTestId(/^workout-day-0-exercise-\d+$/)
        .map((node) => within(node).queryAllByText(/.+/)[0]!.props.children as string),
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

describe('Meu treino: ordem, remover, duplicar e trocar', () => {
  it('TRN-04: "Subir" e "Descer" trocam vizinhos; nas pontas o botão fica desativado (decisão 88)', async () => {
    const app = await open();
    const [a, , c] = app.ids;
    expect(screen.getByTestId(`exercise-${a}-up`)).toBeDisabled();
    expect(screen.getByTestId(`exercise-${c}-down`)).toBeDisabled();
    await tap(`exercise-${c}-up`);
    expect(app.shown()).toEqual([PUSH_UP.name, PLANK.name, SQUAT.name]);
    await tap(`exercise-${a}-down`);
    expect(app.shown()).toEqual([PLANK.name, PUSH_UP.name, SQUAT.name]);
    expect(app.rows().map((r) => r.position)).toEqual([0, 1, 2]);
  });

  it('A11Y-01: cada ação diz de qual exercício é, para o leitor de tela', async () => {
    await open();
    expect(screen.getByRole('button', { name: `Subir: ${SQUAT.name}` })).toBeTruthy();
    expect(screen.getByRole('button', { name: `Remover: ${PLANK.name}` })).toBeTruthy();
  });

  it('TRN-03: remover grava na hora e "Desfazer" devolve à mesma posição (decisão 87)', async () => {
    const app = await open();
    await tap(`exercise-${app.ids[1]}-remove`);
    expect(app.shown()).toEqual([PUSH_UP.name, PLANK.name]);
    expect(app.rows()).toHaveLength(2);
    expect(screen.getByTestId('undo-banner')).toHaveTextContent(`${SQUAT.name} saiu do treino.`, {
      exact: false,
    });
    await tap('undo-remove');
    expect(app.shown()).toEqual([PUSH_UP.name, SQUAT.name, PLANK.name]);
    expect(app.rows()[1]!.id).not.toBe(app.ids[1]);
    expect(screen.queryByTestId('undo-banner')).toBeNull();
  });

  it('TRN-03: "Desfazer" some depois de 10 s', async () => {
    const app = await open();
    await tap(`exercise-${app.ids[0]}-remove`);
    await act(async () => app.data.timers.advance(UNDO_MS - 1));
    await settle();
    expect(screen.getByTestId('undo-banner')).toBeTruthy();
    await act(async () => app.data.timers.advance(1));
    await settle();
    expect(screen.queryByTestId('undo-banner')).toBeNull();
    expect(UNDO_MS).toBe(10_000);
  });

  it('TRN-03: sair da tela encerra o "Desfazer"', async () => {
    const app = await open();
    await tap(`exercise-${app.ids[0]}-remove`);
    await act(async () => router.navigate('/'));
    await settle();
    expect(screen.getByRole('header', { name: 'Hoje' })).toBeTruthy();
    await act(async () => router.navigate('/workout'));
    await settle();
    expect(screen.queryByTestId('undo-banner')).toBeNull();
    expect(app.shown()).toEqual([SQUAT.name, PLANK.name]);
  });

  it('TRN-05: duplicar põe a cópia logo abaixo (decisão 89)', async () => {
    const app = await open();
    await tap(`exercise-${app.ids[0]}-duplicate`);
    expect(app.shown()).toEqual([PUSH_UP.name, PUSH_UP.name, SQUAT.name, PLANK.name]);
  });

  it('GER-28: "Trocar" mostra outro exercício e só troca ao confirmar', async () => {
    const app = await open();
    await tap(`exercise-${app.ids[0]}-swap`);
    const proposal = screen.getByTestId('swap-proposal');
    const name = within(proposal).getByText(/^Trocar por .+\?$/).props.children as string;
    await tap('swap-cancel');
    expect(app.shown()).toEqual([PUSH_UP.name, SQUAT.name, PLANK.name]);

    await tap(`exercise-${app.ids[0]}-swap`);
    const chosen = (
      within(screen.getByTestId('swap-proposal')).getByText(/^Trocar por .+\?$/).props
        .children as string
    ).replace(/^Trocar por (.+)\?$/, '$1');
    expect(name).toMatch(/^Trocar por /);
    await tap('swap-apply');
    expect(app.shown()[0]).toBe(chosen);
    expect(chosen).not.toBe(PUSH_UP.name);
    expect(app.shown().slice(1)).toEqual([SQUAT.name, PLANK.name]);
  });
});

describe('editar um exercício', () => {
  const openEdit = async (app: Awaited<ReturnType<typeof open>>, index = 0) => {
    await tap(`exercise-${app.ids[index]}-edit`);
    expect(screen.getByTestId('edit-sets')).toBeTruthy();
  };

  it('TRN-07: salvar grava séries, faixa, descanso e notas, e o cartão mostra os novos controles', async () => {
    const app = await open();
    await openEdit(app);
    await type('edit-sets', '4');
    await type('edit-reps-min', '6');
    await type('edit-reps-max', '8');
    await type('edit-rest', '90');
    await type('edit-notes', 'Mãos na largura dos ombros');
    await tap('edit-save');
    const row = app.rows()[0]!;
    expect(row).toMatchObject({
      sets: 4,
      repsMin: 6,
      repsMax: 8,
      restS: 90,
      notes: 'Mãos na largura dos ombros',
    });
    expect(screen.getByTestId(`exercise-${row.id}-controls`)).toHaveTextContent(
      formatPrescription(
        buildPrescription({
          sets: 4,
          reps: { min: 6, max: 8 },
          restSeconds: 90,
          seconds: null,
          loadMode: null,
        }),
      ),
    );
    expect(screen.getByText('Mãos na largura dos ombros')).toBeTruthy();
  });

  it('TRN-07: valor fora do limite mostra a mensagem e não grava nada', async () => {
    const app = await open();
    const before = pendingItems(app.db()).length;
    await openEdit(app);
    await type('edit-sets', '11');
    await tap('edit-save');
    expect(screen.getByText(PRESCRIPTION_MESSAGES.sets)).toBeTruthy();
    expect(pendingItems(app.db())).toHaveLength(before);
    expect(app.rows()[0]!.sets).toBe(buildPrescription().sets);
  });

  it('CTL-01: desligar o último entre repetições e tempo é recusado na tela', async () => {
    const app = await open();
    await openEdit(app);
    await tap('edit-controls-reps');
    expect(screen.getByTestId('edit-controls-error')).toHaveTextContent(
      'Repetições ou tempo precisa ficar ligado.',
    );
    expect(screen.getByTestId('edit-controls-reps-mark-on')).toBeTruthy();
  });

  it('TRN-06: ligar o tempo preenche 30–60 s; salvar grava os dois controles sem mudar o catálogo', async () => {
    const app = await open();
    await openEdit(app);
    await tap('edit-controls-time');
    expect(screen.getByTestId('edit-seconds-min').props.value).toBe('30');
    expect(screen.getByTestId('edit-seconds-max').props.value).toBe('60');
    await tap('edit-save');
    expect(app.rows()[0]).toMatchObject({
      tracksReps: true,
      tracksTime: true,
      durationMinS: 30,
      durationMaxS: 60,
    });
  });

  it('GER-15: travar no editor marca o exercício no cartão', async () => {
    const app = await open();
    await openEdit(app);
    await tap('edit-lock-locked');
    await tap('edit-save');
    expect(app.rows()[0]!.isLocked).toBe(true);
    expect(screen.getByTestId(`exercise-${app.ids[0]}-locked`)).toBeTruthy();
  });

  it('TRN-07: "Cancelar" não grava nada', async () => {
    const app = await open();
    const before = pendingItems(app.db()).length;
    await openEdit(app);
    await type('edit-sets', '5');
    await tap('edit-cancel');
    expect(pendingItems(app.db())).toHaveLength(before);
    expect(app.rows()[0]!.sets).toBe(buildPrescription().sets);
  });
});

describe('adicionar exercício e alertas', () => {
  it('TRN-17: só aparecem exercícios possíveis na Casa, sem os bloqueados; o escolhido entra no fim', async () => {
    const app = await open({ blocked: [exerciseBySlug('glute-bridge').id] });
    await tap('workout-day-0-add');
    expect(screen.getByTestId('add-where')).toHaveTextContent(
      'Só aparecem exercícios possíveis em Casa.',
    );
    expect(screen.queryByTestId(`add-${exerciseBySlug('barbell-back-squat').id}`)).toBeNull();
    expect(screen.queryByTestId(`add-${exerciseBySlug('glute-bridge').id}`)).toBeNull();
    await type('add-search', 'joelhos');
    expect(screen.queryByTestId(`add-${PUSH_UP.id}`)).toBeNull();
    await type('add-search', '');
    await tap(`add-${DIP.id}`);
    expect(app.shown()).toEqual([PUSH_UP.name, SQUAT.name, PLANK.name, DIP.name]);
  });

  it('TRN-20: com limitação no punho, a flexão não aparece para adicionar (decisão 100)', async () => {
    await open({ exercises: [SQUAT.id], limitations: ['wrist'] });
    await tap('workout-day-0-add');
    expect(screen.queryByTestId(`add-${PUSH_UP.id}`)).toBeNull();
    expect(screen.getByTestId(`add-${PLANK.id}`)).toBeTruthy();
  });

  it('AMB-16: o exercício que pode usar a cadeira mostra o alerta de segurança; os outros, não', async () => {
    const app = await open({ exercises: [DIP.id, PUSH_UP.id] });
    expect(screen.getByTestId(`exercise-${app.ids[0]}-safety`)).toHaveTextContent(
      /^Use .+ só se estiver firme, estável e suportar o seu peso\.$/,
    );
    expect(screen.queryByTestId(`exercise-${app.ids[1]}-safety`)).toBeNull();
  });

  it('TRN-19: exercício bloqueado continua no treino, marcado, com a opção de trocar (decisão 93)', async () => {
    const app = await open({ blocked: [SQUAT.id] });
    expect(screen.getByTestId(`exercise-${app.ids[1]}-blocked`)).toBeTruthy();
    expect(screen.getByTestId(`exercise-${app.ids[1]}-swap`)).toBeTruthy();
    expect(screen.queryByTestId(`exercise-${app.ids[0]}-blocked`)).toBeNull();
    expect(app.rows()).toHaveLength(3);
  });
});
