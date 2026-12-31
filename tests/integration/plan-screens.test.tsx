import { act, fireEvent, renderRouter, screen, within } from 'expo-router/testing-library';

import { workoutPlans } from '../../src/data/local/schema';
import { createCatalogRepository } from '../../src/data/repositories/catalog';
import { createEnvironmentsRepository } from '../../src/data/repositories/environments';
import { buildGenerationInput } from '../../src/data/repositories/generation-input';
import { createHealthScreeningsRepository } from '../../src/data/repositories/health-screenings';
import { createPlansRepository } from '../../src/data/repositories/plans';
import { createPreferencesRepository } from '../../src/data/repositories/profile';
import { generateWorkoutPlan } from '../../src/domain/generator/generate';
import { CONSENT_VERSION } from '../../src/domain/profile/consent';
import { SCREENING_QUESTIONS, type ScreeningAnswers } from '../../src/domain/profile/screening';
import { formatPrescription } from '../../src/domain/tracking/format';
import type { AuthRuntime } from '../../src/features/auth/runtime';
import type { DataRuntime } from '../../src/features/sync/runtime';
import { equipmentId } from '../builders/local-context';
import { pressTwiceAtOnce } from '../support/double-press';
import { ANA, fakeAuthRuntime } from '../support/fake-auth-runtime';
import { fakeDataRuntime } from '../support/fake-data-runtime';

let mockRuntime: AuthRuntime;
jest.mock('@/features/auth/runtime', () => ({ getAuthRuntime: () => mockRuntime }));
let mockData: DataRuntime;
jest.mock('@/features/sync/runtime', () => ({ getDataRuntime: () => mockData }));

const answers = (yes: boolean) =>
  Object.fromEntries(SCREENING_QUESTIONS.map((q) => [q.key, yes])) as ScreeningAnswers;

async function settle() {
  for (let i = 0; i < 20; i++) await act(async () => Promise.resolve());
}

/**
 * Ana já concluiu o questionário: preferências, triagem e um ambiente. `equipment` são os slugs do
 * ambiente "Casa"; sem `environment`, a conta fica sem ambiente.
 */
async function open({
  risk = false,
  environment = true,
  equipment = ['mat'],
  url = '/',
}: { risk?: boolean; environment?: boolean; equipment?: string[]; url?: string } = {}) {
  const data = fakeDataRuntime();
  data.seed(ANA.id, (ctx) => {
    createPreferencesRepository(ctx).save({
      goal: 'general_health',
      daysPerWeek: 3,
      sessionMinutes: 45,
      trainingStyle: 'balanced',
      priorityMuscleIds: [],
    });
    createHealthScreeningsRepository(ctx).record({
      answers: answers(risk),
      consent: { version: CONSENT_VERSION, acceptedAt: '2027-03-01T10:00:00.000Z' },
    });
    if (environment) {
      createEnvironmentsRepository(ctx).create({
        name: 'Casa',
        type: 'home',
        isDefault: true,
        equipment: equipment.map((slug) => ({ equipmentId: equipmentId(slug) })),
      });
    }
  });
  mockRuntime = (await fakeAuthRuntime({ signedIn: true })).runtime;
  mockData = data.runtime;
  await renderRouter('./app', { initialUrl: url });
  await screen.findAllByRole('header');
  await settle();
  const db = () => data.files.get(ANA.id)!.db;
  const ctx = () => ({ db: db(), userId: ANA.id, now: () => '', newId: () => '' });
  return {
    db,
    plans: () => createPlansRepository(ctx()),
    planRows: () => db().select().from(workoutPlans).all(),
    catalog: () => createCatalogRepository(db()).domainCatalog(),
  };
}

const tap = async (testID: string) => {
  await fireEvent.press(screen.getByTestId(testID));
  await settle();
};
const press = async (name: string | RegExp) => {
  await fireEvent.press(screen.getByRole('button', { name }));
  await settle();
};
/** O texto de cada exercício de um dia, na ordem da tela. */
const dayTexts = (testID: string) =>
  screen.queryAllByTestId(new RegExp(`^${testID}-exercise-\\d+$`)).map((node) =>
    within(node)
      .queryAllByText(/.+/)
      .map((t) => t.props.children)
      .join(' | '),
  );

describe('gerar o treino e a prévia', () => {
  it('TRN-12: nada é gerado sozinho; Hoje oferece "Gerar meu treino" (decisão 85)', async () => {
    const app = await open();
    expect(app.plans().active()).toBeNull();
    expect(screen.getByTestId('start-plan')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Gerar meu treino' })).toBeTruthy();
  });

  it('TRN-12: a prévia não grava nada; "Cancelar" volta sem plano', async () => {
    const app = await open();
    await tap('plan-generate');
    expect(screen.getByText('Prévia do treino')).toBeTruthy();
    expect(screen.getByTestId('preview-day-0')).toBeTruthy();
    expect(app.planRows()).toHaveLength(0);
    await press('Cancelar');
    expect(screen.getByTestId('start-plan')).toBeTruthy();
    expect(app.planRows()).toHaveLength(0);
  });

  it('TRN-12: "Usar este plano" grava o plano mostrado na prévia e abre Meu treino', async () => {
    const app = await open();
    await tap('plan-generate');
    const shown = [0, 1, 2].map((i) => dayTexts(`preview-day-${i}`));
    await tap('plan-accept');
    const active = app.plans().active()!;
    expect(active.plan.source).toBe('generated');
    expect(screen.getByRole('header', { name: 'Meu treino' })).toBeTruthy();
    const catalog = app.catalog();
    const names = new Map(catalog.exercises.map((e) => [e.id, e.name]));
    active.workouts.forEach((w, i) => {
      // Meu treino mostra o mesmo plano da prévia: nome e controles de cada exercício.
      expect(dayTexts(`workout-day-${i}`).map((t) => t.split(' | ').slice(0, 2))).toEqual(
        shown[i]!.map((t) => t.split(' | ').slice(0, 2)),
      );
      expect(dayTexts(`workout-day-${i}`).map((t) => t.split(' | ')[0])).toEqual(
        w.exercises.map((e) => names.get(e.exerciseId)),
      );
    });
    const generated = generateWorkoutPlan(
      active.plan.generationInput as Parameters<typeof generateWorkoutPlan>[0],
      catalog,
      active.plan.seed!,
    );
    if (!generated.ok) throw new Error('não gerou');
    expect(
      generated.plan.days.map((d) => d.exercises.map((e) => formatPrescription(e.prescription))),
    ).toEqual(shown.map((day) => day.map((t) => t.split(' | ')[1])));
  });

  it('GER-27: "Gerar outro" usa nova semente; o plano atual só muda ao usar a prévia', async () => {
    const app = await open();
    await tap('plan-generate');
    await tap('plan-accept');
    const first = app.plans().active()!;

    await tap('plan-generate');
    expect(screen.getByText('Seu plano atual só muda se você usar este.')).toBeTruthy();
    await tap('plan-regenerate');
    await tap('plan-regenerate');
    expect(app.plans().active()!.plan.id).toBe(first.plan.id);
    expect(app.planRows()).toHaveLength(1);

    await tap('plan-accept');
    const second = app.plans().active()!;
    expect(second.plan.id).not.toBe(first.plan.id);
    expect(second.plan.seed).not.toBe(first.plan.seed);
    expect(app.planRows().find((p) => p.id === first.plan.id)?.status).toBe('archived');
  });

  it('TRN-14: toque duplo em "Usar este plano" grava um plano só', async () => {
    const app = await open();
    await tap('plan-generate');
    const accept = screen.getByTestId('plan-accept');
    await pressTwiceAtOnce(accept);
    await settle();
    expect(app.planRows()).toHaveLength(1);
  });

  it('TRN-13: a prévia mostra cada dia com o ambiente e o tempo estimado', async () => {
    await open();
    await tap('plan-generate');
    for (const i of [0, 1, 2]) {
      expect(screen.getByTestId(`preview-day-${i}-info`)).toHaveTextContent(
        /^Casa · cerca de \d+ min/,
      );
    }
  });

  it('TRN-13: só com colchonete, a prévia avisa que costas e bíceps terão menos estímulo, com motivo e sugestão', async () => {
    await open({ equipment: ['mat'] });
    await tap('plan-generate');
    expect(
      within(screen.getByTestId('plan-warnings')).getByText(
        /^Costas.* e bíceps terão menos estímulo neste ambiente\./,
      ),
    ).toBeTruthy();
    for (const muscle of ['back', 'biceps']) {
      const row = screen.getByTestId(`coverage-${muscle}`);
      expect(within(row).getByText(/: (Poucas opções|Sem opção)$/)).toBeTruthy();
      expect(
        within(row).getByText(
          /^(Nenhum exercício disponível neste ambiente trabalha|Faltam movimentos de) .+\.$/,
        ),
      ).toBeTruthy();
    }
    expect(
      within(screen.getByTestId('plan-coverage')).getAllByText(/^Mais opções com: .+\.$/).length,
    ).toBeGreaterThan(0);
  });

  it('TRN-15: com risco na triagem, Hoje não oferece gerar, só "Montar meu treino" (decisão 90)', async () => {
    const app = await open({ risk: true });
    expect(screen.getByTestId('health-gate')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Gerar meu treino' })).toBeNull();
    await press('Montar meu treino');
    const active = app.plans().active()!;
    expect(active.plan.source).toBe('manual');
    expect(active.workouts.map((w) => w.name)).toEqual(['Treino A', 'Treino B', 'Treino C']);
    for (const i of [0, 1, 2]) {
      expect(
        within(screen.getByTestId(`workout-day-${i}`)).getByText(
          'Nenhum exercício neste dia ainda.',
        ),
      ).toBeTruthy();
      expect(screen.getByTestId(`workout-day-${i}-info`)).toHaveTextContent('Casa');
    }
  });

  it('USR-02: com risco na triagem, a prévia aberta direto recusa gerar e oferece montar', async () => {
    const app = await open({ risk: true, url: '/plan-preview' });
    expect(screen.getByText('A geração está bloqueada')).toBeTruthy();
    expect(screen.queryByTestId('plan-accept')).toBeNull();
    await tap('plan-manual');
    expect(app.plans().active()!.plan.source).toBe('manual');
  });

  it('TRN-16: sem ambiente, a prévia diz o que falta e leva ao cadastro', async () => {
    const app = await open({ environment: false });
    await tap('plan-generate');
    expect(screen.getByText('Cadastre onde você treina')).toBeTruthy();
    await press('Cadastrar ambiente');
    expect(screen.getByTestId('environment-name')).toBeTruthy();
    expect(app.planRows()).toHaveLength(0);
  });

  it('TRN-11: a prévia usa a entrada montada do aparelho (mesma entrada, mesmo plano para a semente)', async () => {
    const app = await open();
    await tap('plan-generate');
    await tap('plan-accept');
    const active = app.plans().active()!;
    const input = buildGenerationInput(
      { db: app.db(), userId: ANA.id, now: () => '', newId: () => '' },
      '2027-03-10',
    );
    if (!input.ok) throw new Error(input.reason);
    expect(active.plan.generationInput).toMatchObject({
      ...input.input,
      previousPlanExerciseIds: [],
      locked: [],
    });
  });
});
