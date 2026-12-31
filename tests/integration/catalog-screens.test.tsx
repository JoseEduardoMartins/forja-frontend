import { router } from 'expo-router';
import { act, fireEvent, renderRouter, screen } from 'expo-router/testing-library';

import { createCatalogRepository } from '../../src/data/repositories/catalog';
import { createCustomExercisesRepository } from '../../src/data/repositories/custom-exercises';
import { createEnvironmentsRepository } from '../../src/data/repositories/environments';
import { createExercisePreferencesRepository } from '../../src/data/repositories/exercise-preferences';
import { createHealthScreeningsRepository } from '../../src/data/repositories/health-screenings';
import { createPlansRepository } from '../../src/data/repositories/plans';
import { createPreferencesRepository } from '../../src/data/repositories/profile';
import { pendingItems } from '../../src/data/sync/outbox';
import {
  CUSTOM_EXERCISE_MESSAGES,
  type CustomExerciseDraft,
} from '../../src/domain/catalog/custom';
import { CONSENT_VERSION } from '../../src/domain/profile/consent';
import { SCREENING_QUESTIONS, type ScreeningAnswers } from '../../src/domain/profile/screening';
import type { AuthRuntime } from '../../src/features/auth/runtime';
import type { DataRuntime } from '../../src/features/sync/runtime';
import { buildPrescription, domainCatalog, exerciseBySlug, muscleId } from '../builders/domain';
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
const BARBELL_SQUAT = exerciseBySlug('barbell-back-squat');

const ownDraft: CustomExerciseDraft = {
  name: 'Ponte no sofá',
  instructions: '',
  movementPattern: 'hinge',
  difficulty: 1,
  impact: 'low',
  tracksReps: true,
  tracksTime: false,
  tracksLoad: false,
  loadMode: 'total',
  muscles: [{ muscleGroupId: muscleId('glutes'), role: 'primary' }],
  equipmentIds: [],
  contraindications: [],
};

/**
 * Ana com o questionário feito, a "Casa" (colchonete) e um plano manual de um dia com o
 * agachamento. Com `own`, também um exercício próprio; com `ownInPlan`, ele está no treino.
 */
async function open({ own = false, ownInPlan = false } = {}) {
  const data = fakeDataRuntime();
  let ownId = '';
  let homeId = '';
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
    homeId = createEnvironmentsRepository(ctx).create({
      name: 'Casa',
      type: 'home',
      isDefault: true,
      equipment: [{ equipmentId: equipmentId('mat') }],
    }).id;
    const plans = createPlansRepository(ctx);
    const day = plans.createManual({ days: 1, environmentId: homeId }).workouts[0]!;
    plans.addExercise(day.id, SQUAT.id, buildPrescription());
    if (own || ownInPlan) ownId = createCustomExercisesRepository(ctx).create(ownDraft);
    if (ownInPlan) plans.addExercise(day.id, ownId, buildPrescription());
  });
  mockRuntime = (await fakeAuthRuntime({ signedIn: true })).runtime;
  mockData = data.runtime;
  await renderRouter('./app', { initialUrl: '/workout' });
  await screen.findAllByRole('header');
  await settle();
  const db = () => data.files.get(ANA.id)!.db;
  const ctx = () => ({ db: db(), userId: ANA.id, now: () => '', newId: () => '' });
  return {
    ownId,
    homeId,
    db,
    preferences: () => createExercisePreferencesRepository(ctx()),
    mine: () => createCatalogRepository(db()).domainCatalog({ ownerId: ANA.id }).exercises,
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
const count = () => screen.getByTestId('catalog-count');
const listed = () => screen.queryAllByTestId(/^catalog-[0-9a-f-]{36}$/).length;

describe('catálogo: busca e filtros', () => {
  it('CAT-12: abre de Meu treino com todo o catálogo; a busca ignora acentos', async () => {
    await open();
    await tap('open-catalog');
    expect(screen.getByRole('header', { name: 'Catálogo de exercícios' })).toBeTruthy();
    expect(count()).toHaveTextContent(`${domainCatalog.exercises.length} exercícios`);
    expect(listed()).toBe(domainCatalog.exercises.length);
    await type('catalog-search', 'FLEXAO');
    expect(screen.getByTestId(`catalog-${PUSH_UP.id}`)).toBeTruthy();
    expect(screen.queryByTestId(`catalog-${SQUAT.id}`)).toBeNull();
  });

  it('CAT-13: filtrar por padrão de movimento mostra só aquele padrão', async () => {
    await open();
    await tap('open-catalog');
    await tap('catalog-filters-toggle');
    await tap('catalog-pattern-vertical_pull');
    const expected = domainCatalog.exercises.filter((e) => e.movementPattern === 'vertical_pull');
    expect(listed()).toBe(expected.length);
    expect(screen.getByTestId('catalog-filters-toggle')).toHaveTextContent(
      'Esconder filtros (1 ativo)',
    );
  });

  it('CAT-14: "Disponível em Casa" esconde o que precisa de barra', async () => {
    const app = await open();
    await tap('open-catalog');
    await tap('catalog-filters-toggle');
    await tap(`catalog-environment-${app.homeId}`);
    expect(screen.queryByTestId(`catalog-${BARBELL_SQUAT.id}`)).toBeNull();
    expect(screen.getByTestId(`catalog-${SQUAT.id}`)).toBeTruthy();
    expect(listed()).toBeLessThan(domainCatalog.exercises.length);
  });

  it('A11Y-01: busca sem resultado mostra o vazio e "Limpar filtros" volta tudo', async () => {
    await open();
    await tap('open-catalog');
    await type('catalog-search', 'zzzz');
    expect(screen.getByTestId('catalog-empty')).toBeTruthy();
    expect(count()).toHaveTextContent('0 exercícios');
    await tap('catalog-clear');
    expect(listed()).toBe(domainCatalog.exercises.length);
  });
});

describe('catálogo: favoritos e bloqueios', () => {
  it('TRN-09: favoritar e bloquear pelo detalhe; a lista mostra a marca em texto', async () => {
    const app = await open();
    await tap('open-catalog');
    await tap(`catalog-${PUSH_UP.id}`);
    expect(screen.getByTestId('exercise-status')).toHaveTextContent('Sem marca.');
    await tap('exercise-favorite');
    expect(screen.getByTestId('exercise-status')).toHaveTextContent(
      'Favorito: aparece mais ao gerar o treino.',
    );
    expect(app.preferences().favoriteIds()).toEqual([PUSH_UP.id]);
    await tap('exercise-block');
    expect(app.preferences().of(PUSH_UP.id)).toBe('blocked');
    expect(app.preferences().favoriteIds()).toEqual([]);
    expect(screen.getByTestId('exercise-favorite')).toHaveTextContent('Favoritar');
    await tap('exercise-block');
    expect(app.preferences().of(PUSH_UP.id)).toBeNull();
    await tap('exercise-block');
    await act(async () => router.back());
    await settle();
    expect(screen.getByTestId(`catalog-${PUSH_UP.id}-detail`)).toHaveTextContent(/· Bloqueado$/);
  });

  it('TRN-19: bloquear um exercício que está no treino não o tira de lá (decisão 93)', async () => {
    const app = await open();
    await tap('open-catalog');
    await tap(`catalog-${SQUAT.id}`);
    await tap('exercise-block');
    const plans = createPlansRepository({
      db: app.db(),
      userId: ANA.id,
      now: () => '',
      newId: () => '',
    });
    expect(plans.active()!.workouts[0]!.exercises.map((e) => e.exerciseId)).toEqual([SQUAT.id]);
  });
});

describe('catálogo: exercícios próprios (decisões 92 e 101)', () => {
  it('CAT-16: salvar vazio mostra a mensagem de cada campo e não grava nada', async () => {
    const app = await open();
    await tap('open-catalog');
    await tap('catalog-create');
    const before = pendingItems(app.db()).length;
    await tap('custom-name');
    await tap('custom-controls-reps');
    await tap('custom-save');
    expect(screen.getByText(CUSTOM_EXERCISE_MESSAGES.name)).toBeTruthy();
    expect(screen.getByTestId('custom-pattern-error')).toHaveTextContent(
      CUSTOM_EXERCISE_MESSAGES.movementPattern,
    );
    expect(screen.getByTestId('custom-difficulty-error')).toHaveTextContent(
      CUSTOM_EXERCISE_MESSAGES.difficulty,
    );
    expect(screen.getByTestId('custom-impact-error')).toHaveTextContent(
      CUSTOM_EXERCISE_MESSAGES.impact,
    );
    expect(screen.getByTestId('custom-muscles-error')).toHaveTextContent(
      CUSTOM_EXERCISE_MESSAGES.muscles,
    );
    expect(screen.getByTestId('custom-controls-error')).toHaveTextContent(
      CUSTOM_EXERCISE_MESSAGES.controls,
    );
    expect(pendingItems(app.db())).toHaveLength(before);
    expect(app.mine().filter((e) => e.name === '')).toHaveLength(0);
  });

  it('CAT-15: criar um exercício próprio; ele aparece no catálogo marcado como meu', async () => {
    const app = await open();
    await tap('open-catalog');
    await tap('catalog-create');
    await type('custom-name', 'Remada na porta');
    await tap('custom-pattern-horizontal_pull');
    await tap('custom-difficulty-1');
    await tap('custom-impact-low');
    await tap(`custom-primary-${muscleId('back')}`);
    await tap(`custom-secondary-${muscleId('biceps')}`);
    await tap(`custom-equipment-${equipmentId('towel')}`);
    await tap('custom-avoid-shoulder');
    await tap('custom-save');
    const saved = app.mine().find((e) => e.name === 'Remada na porta')!;
    expect(saved).toMatchObject({
      movementPattern: 'horizontal_pull',
      difficulty: 1,
      impact: 'low',
      contraindications: ['shoulder'],
      equipmentOptions: [[{ optionGroup: 1, equipmentId: equipmentId('towel'), minQuantity: 1 }]],
    });
    expect(saved.muscles).toEqual([
      { muscleGroupId: muscleId('back'), role: 'primary' },
      { muscleGroupId: muscleId('biceps'), role: 'secondary' },
    ]);
    expect(screen.getByTestId(`catalog-${saved.id}-detail`)).toHaveTextContent(
      'puxar na horizontal · Meu exercício',
    );
  });

  it('CAT-17: editar pelo detalhe troca o nome e mantém o resto', async () => {
    const app = await open({ own: true });
    await tap('open-catalog');
    await tap(`catalog-${app.ownId}`);
    expect(screen.getByTestId('exercise-own')).toBeTruthy();
    expect(screen.getByTestId('exercise-equipment')).toHaveTextContent(
      'Precisa de: só o corpo e o chão.',
    );
    await tap('exercise-edit');
    expect(screen.getByTestId('custom-name').props.value).toBe('Ponte no sofá');
    await type('custom-name', 'Ponte no sofá, uma perna');
    await tap('custom-save');
    expect(screen.getByRole('header', { name: 'Ponte no sofá, uma perna' })).toBeTruthy();
    expect(app.mine().find((e) => e.id === app.ownId)).toMatchObject({
      name: 'Ponte no sofá, uma perna',
      movementPattern: 'hinge',
    });
  });

  it('CAT-18: excluir pede confirmação; depois sai do catálogo e fica no treino com o nome', async () => {
    const app = await open({ ownInPlan: true });
    await tap('open-catalog');
    await tap(`catalog-${app.ownId}`);
    await tap('exercise-delete');
    await tap('exercise-delete-cancel');
    expect(app.mine().map((e) => e.id)).toContain(app.ownId);
    await tap('exercise-delete');
    await tap('exercise-delete-confirm');
    expect(app.mine().map((e) => e.id)).not.toContain(app.ownId);
    expect(screen.queryByTestId(`catalog-${app.ownId}`)).toBeNull();
    await act(async () => router.navigate('/workout'));
    await settle();
    expect(screen.getByTestId('workout-day-0-exercise-1')).toHaveTextContent(/^Ponte no sofá/);
    expect(screen.queryByText('Exercício removido do catálogo')).toBeNull();
  });

  it('TRN-17: o exercício criado no catálogo dá para adicionar e aparece em Meu treino com o nome', async () => {
    await open();
    await tap('open-catalog');
    await tap('catalog-create');
    await type('custom-name', 'Remada na porta');
    await tap('custom-pattern-horizontal_pull');
    await tap('custom-difficulty-1');
    await tap('custom-impact-low');
    await tap(`custom-primary-${muscleId('back')}`);
    await tap('custom-save');
    await act(async () => router.navigate('/workout'));
    await settle();
    await tap('workout-day-0-add');
    const button = screen.getByRole('button', { name: 'Adicionar Remada na porta' });
    await fireEvent.press(button);
    await settle();
    expect(screen.getByTestId('workout-day-0-exercise-1')).toHaveTextContent(/^Remada na porta/);
  });
});
