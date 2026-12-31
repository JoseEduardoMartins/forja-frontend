import { act, fireEvent, renderRouter, screen, within } from 'expo-router/testing-library';

import { createEnvironmentsRepository } from '../../src/data/repositories/environments';
import { createOnboardingDraftStore } from '../../src/data/repositories/onboarding-draft';
import { environmentSummary } from '../../src/domain/environment/summary';
import type { OnboardingAnswers } from '../../src/domain/onboarding/steps';
import type { AuthRuntime } from '../../src/features/auth/runtime';
import type { DataRuntime } from '../../src/features/sync/runtime';
import { buildEnvironment, domainCatalog, item } from '../builders/domain';
import { equipmentId } from '../builders/local-context';
import { ANA, fakeAuthRuntime } from '../support/fake-auth-runtime';
import { fakeDataRuntime, SCREEN_START } from '../support/fake-data-runtime';

let mockRuntime: AuthRuntime;
jest.mock('@/features/auth/runtime', () => ({ getAuthRuntime: () => mockRuntime }));
let mockData: DataRuntime;
jest.mock('@/features/sync/runtime', () => ({ getDataRuntime: () => mockData }));

/** Respostas dos passos 1 a 8, como se a pessoa já tivesse passado por eles. */
const answered: OnboardingAnswers = {
  name: 'Ana',
  birthDate: '1990-05-20',
  heightCm: 165,
  weightKg: 62.5,
  sex: null,
  goal: 'hypertrophy',
  level: 'beginner',
  daysPerWeek: 3,
  sessionMinutes: 45,
  trainingStyle: 'balanced',
  priorityMuscleIds: [],
  limitations: [],
};

async function settle() {
  for (let i = 0; i < 20; i++) await act(async () => Promise.resolve());
}

async function open(data: ReturnType<typeof fakeDataRuntime>, url = '/') {
  mockRuntime = (await fakeAuthRuntime({ signedIn: true })).runtime;
  mockData = data.runtime;
  await renderRouter('./app', { initialUrl: url });
  await screen.findAllByRole('header');
  await settle();
  const db = () => data.files.get(ANA.id)!.db;
  return { db, draft: () => createOnboardingDraftStore(db()).get() };
}

/** Questionário parado no passo do ambiente. */
async function atEnvironment(answers: OnboardingAnswers = answered) {
  const data = fakeDataRuntime({ onboarded: false });
  data.seed(ANA.id, (ctx) =>
    createOnboardingDraftStore(ctx.db).save({ step: 'environment', answers }),
  );
  return open(data);
}

const press = async (name: string | RegExp, role: 'button' | 'radio' | 'checkbox' = 'button') => {
  await fireEvent.press(screen.getByRole(role, { name }));
  await settle();
};
const tap = async (testID: string) => {
  await fireEvent.press(screen.getByTestId(testID));
  await settle();
};
const type = async (testID: string, text: string) => {
  await fireEvent.changeText(screen.getByTestId(testID), text);
  await settle();
};
const isMarked = (slug: string) => screen.queryByTestId(`equipment-${slug}-mark-on`) !== null;
const nextButton = () => screen.getByTestId('onboarding-next');

describe('cadastro do ambiente no questionário', () => {
  it('ONB-11: tipo e nome são obrigatórios; o nome vem do tipo e pode ser editado', async () => {
    const { draft } = await atEnvironment();
    expect(screen.getByRole('header', { name: 'Onde você vai treinar?' })).toBeOnTheScreen();
    expect(screen.getByText('Passo 9 de 11')).toBeOnTheScreen();
    expect(nextButton()).toBeDisabled();
    await tap('environment-type-home');
    expect(screen.getByTestId('environment-name')).toHaveDisplayValue('Casa');
    expect(nextButton()).toBeEnabled();
    await type('environment-name', '');
    expect(screen.getByText('Dê um nome ao ambiente.')).toBeOnTheScreen();
    expect(nextButton()).toBeDisabled();
    await type('environment-name', 'Casa da praia');
    await tap('onboarding-next');
    expect(screen.getByRole('header', { name: /dados de saúde/i })).toBeOnTheScreen();
    expect(draft().answers.environment).toMatchObject({
      name: 'Casa da praia',
      type: 'home',
      equipment: [],
    });
  });

  it('AMB-11: o modelo preenche a lista e a pessoa corrige; só a academia parcial pede revisão', async () => {
    const { draft } = await atEnvironment();
    await tap('environment-template-full-gym');
    expect(screen.queryByTestId('environment-review')).toBeNull();
    expect(isMarked('leg-press')).toBe(true);
    await tap('environment-template-partial-gym');
    expect(screen.getByTestId('environment-review')).toHaveTextContent(/Revise a lista/);
    expect(screen.getByTestId('environment-name')).toHaveDisplayValue('Academia');
    expect(isMarked('dumbbells')).toBe(true);
    expect(isMarked('flat-bench')).toBe(true);
    await tap('equipment-flat-bench');
    expect(isMarked('flat-bench')).toBe(false);
    await tap('onboarding-next');
    const saved = draft().answers.environment!;
    expect(saved.templateSlug).toBe('partial-gym');
    expect(saved.equipment.map((e) => e.equipmentId)).not.toContain(equipmentId('flat-bench'));
    expect(saved.equipment.map((e) => e.equipmentId)).toContain(equipmentId('dumbbells'));
  });

  it('AMB-12: nenhum modelo marca objeto da casa', async () => {
    await atEnvironment();
    for (const slug of [
      'body-only',
      'body-and-mat',
      'home-accessories',
      'partial-gym',
      'full-gym',
    ]) {
      await tap(`environment-template-${slug}`);
      for (const improvised of ['chair', 'sturdy-table', 'stairs', 'towel', 'backpack']) {
        expect(isMarked(improvised)).toBe(false);
      }
    }
  });

  it('ONB-06: objeto da casa só entra depois de confirmado como firme e estável', async () => {
    const { draft } = await atEnvironment();
    await tap('environment-type-home');
    await tap('equipment-chair');
    expect(screen.getByTestId('improvised-confirmation')).toHaveTextContent(
      /firme, estável e suportar o seu peso/,
    );
    expect(isMarked('chair')).toBe(false);
    await tap('improvised-cancel');
    expect(screen.queryByTestId('improvised-confirmation')).toBeNull();
    expect(isMarked('chair')).toBe(false);

    await tap('equipment-chair');
    await tap('improvised-confirm');
    expect(isMarked('chair')).toBe(true);
    const chair = draft().answers.environment!.equipment.find(
      (e) => e.equipmentId === equipmentId('chair'),
    );
    expect(chair?.safetyConfirmedAt).toBe(new Date(SCREEN_START).toISOString());
  });

  it('ONB-12: "Marcar todos" marca a categoria, menos os objetos da casa, e vira "Desmarcar todos"', async () => {
    await atEnvironment();
    expect(screen.queryByTestId('category-household-all')).toBeNull();
    const weights = screen.getByTestId('category-free_weights-all');
    expect(weights).toHaveTextContent('Marcar todos');
    await tap('category-free_weights-all');
    for (const slug of ['dumbbells', 'kettlebell', 'barbell', 'ez-bar']) {
      expect(isMarked(slug)).toBe(true);
    }
    expect(screen.getByTestId('category-free_weights-all')).toHaveTextContent('Desmarcar todos');
    await tap('category-free_weights-all');
    expect(isMarked('dumbbells')).toBe(false);
  });

  it('ONB-12: a busca acha sem acentos e esconde as categorias sem resultado', async () => {
    await atEnvironment();
    await type('environment-search', 'eliptico');
    expect(screen.getByTestId('equipment-elliptical')).toBeOnTheScreen();
    expect(screen.queryByTestId('equipment-dumbbells')).toBeNull();
    expect(screen.queryByTestId('category-free_weights')).toBeNull();
    await type('environment-search', 'xyz');
    expect(screen.getByText('Nenhum equipamento encontrado.')).toBeOnTheScreen();
    await type('environment-search', '');
    expect(screen.getByTestId('equipment-dumbbells')).toBeOnTheScreen();
  });

  it('ONB-12: marcar um item achado na busca não desmarca os escondidos', async () => {
    await atEnvironment();
    await tap('equipment-dumbbells');
    await type('environment-search', 'kettle');
    await tap('equipment-kettlebell');
    await type('environment-search', '');
    expect(isMarked('dumbbells')).toBe(true);
    expect(isMarked('kettlebell')).toBe(true);

    // Desmarcar o item achado tira só ele, nunca um escondido pela busca.
    await type('environment-search', 'kettle');
    await tap('equipment-kettlebell');
    await type('environment-search', '');
    expect(isMarked('kettlebell')).toBe(false);
    expect(isMarked('dumbbells')).toBe(true);
  });

  it('ONB-05: o resumo mostra exercícios e músculos e muda a cada item marcado', async () => {
    await atEnvironment();
    const empty = environmentSummary(domainCatalog, buildEnvironment());
    const summary = () => screen.getByTestId('environment-summary');
    expect(
      within(summary()).getByText(`${empty.availableCount} exercícios disponíveis`),
    ).toBeOnTheScreen();
    expect(within(summary()).getByTestId('summary-suggestions')).toHaveTextContent(
      /Mais opções com/,
    );

    await tap('equipment-pull-up-bar');
    const withBar = environmentSummary(domainCatalog, buildEnvironment([item('pull-up-bar')]));
    expect(withBar.availableCount).toBeGreaterThan(empty.availableCount);
    expect(
      within(summary()).getByText(`${withBar.availableCount} exercícios disponíveis`),
    ).toBeOnTheScreen();
  });

  it('ONB-05: com o corpo só, o resumo aponta os músculos limitados ou sem opção', async () => {
    await atEnvironment();
    await tap('environment-template-body-only');
    const body = environmentSummary(domainCatalog, buildEnvironment());
    const flagged = body.limited.length + body.none.length;
    expect(flagged).toBeGreaterThan(0);
    const shown = [
      screen.queryByTestId('summary-limited'),
      screen.queryByTestId('summary-none'),
    ].filter(Boolean);
    expect(shown.length).toBeGreaterThan(0);
  });

  it('ONB-13: detalhes de carga são opcionais; texto inválido e peso acima do máximo travam', async () => {
    const { draft } = await atEnvironment();
    await tap('environment-type-home');
    expect(screen.queryByTestId('load-details-toggle')).toBeNull();
    await tap('equipment-dumbbells');
    await tap('load-details-toggle');
    expect(
      screen.getByText('Sem esses detalhes, o app não inventa limites de carga.'),
    ).toBeOnTheScreen();

    await type('loads-dumbbells-list', '2; 4; dois');
    expect(screen.getByText(/Use números maiores que zero/)).toBeOnTheScreen();
    expect(nextButton()).toBeDisabled();
    await type('loads-dumbbells-list', '2; 4; 6,5');
    expect(nextButton()).toBeEnabled();
    await type('loads-dumbbells-max', '5');
    expect(screen.getByTestId('environment-loads-error')).toHaveTextContent(
      'Há peso disponível acima da carga máxima.',
    );
    expect(nextButton()).toBeDisabled();
    await type('loads-dumbbells-max', '10');
    await type('loads-dumbbells-step', '1,5');
    expect(nextButton()).toBeEnabled();
    await tap('onboarding-next');
    expect(draft().answers.environment!.equipment[0]).toMatchObject({
      equipmentId: equipmentId('dumbbells'),
      quantity: 2,
      availableLoadsKg: [2, 4, 6.5],
      loadStepKg: 1.5,
      maxLoadKg: 10,
    });
  });

  it('ONB-13: um campo inválido de um item desmarcado não trava mais', async () => {
    await atEnvironment();
    await tap('environment-type-home');
    await tap('equipment-kettlebell');
    await tap('load-details-toggle');
    await type('loads-kettlebell-step', 'abc');
    expect(nextButton()).toBeDisabled();
    await tap('equipment-kettlebell');
    expect(nextButton()).toBeEnabled();
  });

  it('AMB-07: espaço e impacto vão para o rascunho', async () => {
    const { draft } = await atEnvironment();
    await tap('environment-type-home');
    await tap('environment-space-small');
    await tap('environment-impact-no');
    expect(draft().answers.environment).toMatchObject({ space: 'small', allowsImpact: false });
  });

  it('ONB-02: fechar e abrir de novo volta com a lista e o aviso de revisão', async () => {
    const answers: OnboardingAnswers = {
      ...answered,
      environment: {
        templateSlug: 'partial-gym',
        name: 'Academia do prédio',
        type: 'condo',
        equipment: [{ equipmentId: equipmentId('dumbbells'), quantity: 2 }],
      },
    };
    await atEnvironment(answers);
    expect(screen.getByTestId('environment-name')).toHaveDisplayValue('Academia do prédio');
    expect(screen.getByTestId('environment-review')).toBeOnTheScreen();
    expect(isMarked('dumbbells')).toBe(true);
    expect(isMarked('flat-bench')).toBe(false);
  });

  it('ONB-01: Voltar leva às limitações sem perder a lista', async () => {
    const { draft } = await atEnvironment();
    await tap('environment-type-home');
    await tap('equipment-mat');
    await press('Voltar');
    expect(draft().step).toBe('limitations');
    await tap('onboarding-next');
    expect(isMarked('mat')).toBe(true);
  });
});

describe('Meus ambientes no Perfil', () => {
  /** Conta concluída com Casa (padrão) e Praça. */
  async function withEnvironments() {
    const data = fakeDataRuntime();
    const ids = { home: '', square: '' };
    data.seed(ANA.id, (ctx) => {
      const repo = createEnvironmentsRepository(ctx);
      ids.home = repo.create({
        name: 'Casa',
        type: 'home',
        isDefault: true,
        equipment: [{ equipmentId: equipmentId('mat') }],
      }).id;
      ids.square = repo.create({ name: 'Praça', type: 'outdoor' }).id;
    });
    const opened = await open(data, '/profile');
    const repo = () =>
      createEnvironmentsRepository({
        db: opened.db(),
        userId: ANA.id,
        now: () => new Date(SCREEN_START).toISOString(),
        newId: () => 'x',
      });
    return { ...opened, ids, repo };
  }

  it('AMB-08: lista o padrão primeiro, marcado como padrão', async () => {
    const { ids } = await withEnvironments();
    const section = screen.getByTestId('environments-section');
    expect(within(section).getByTestId(`environment-${ids.home}`)).toHaveTextContent(
      'Casa (padrão)',
    );
    expect(within(section).getByTestId(`environment-${ids.square}`)).toHaveTextContent('Praça');
  });

  it('ONB-11: cadastra outro ambiente pelo Perfil, sem virar o padrão', async () => {
    const { repo } = await withEnvironments();
    await tap('environment-add');
    expect(screen.getByRole('header', { name: 'Novo ambiente' })).toBeOnTheScreen();
    expect(screen.getByTestId('environment-save')).toBeDisabled();
    await tap('environment-type-condo');
    await tap('environment-template-partial-gym');
    await type('environment-name', 'Academia do prédio');
    await tap('environment-save');
    const created = repo()
      .list()
      .find((e) => e.name === 'Academia do prédio')!;
    expect(created).toMatchObject({ type: 'condo', isDefault: false });
    expect(repo().equipmentOf(created.id).length).toBeGreaterThan(0);
    expect(screen.getByText('Academia do prédio')).toBeOnTheScreen();
  });

  it('AMB-11: edita a lista de um ambiente que já existe', async () => {
    const { ids, repo } = await withEnvironments();
    await tap(`environment-${ids.home}`);
    expect(screen.getByRole('header', { name: 'Editar ambiente' })).toBeOnTheScreen();
    expect(isMarked('mat')).toBe(true);
    await tap('equipment-mat');
    await tap('equipment-resistance-band');
    await tap('environment-save');
    expect(
      repo()
        .equipmentOf(ids.home)
        .map((e) => e.equipmentId),
    ).toEqual([equipmentId('resistance-band')]);
  });

  it('AMB-08: "Usar como padrão" troca o padrão', async () => {
    const { ids, repo } = await withEnvironments();
    await tap(`environment-${ids.square}`);
    await tap('environment-set-default');
    expect(repo().getDefault()?.id).toBe(ids.square);
    expect(screen.getByTestId(`environment-${ids.square}`)).toHaveTextContent('Praça (padrão)');
  });

  it('AMB-18: excluir pede confirmação e, sendo o padrão, passa o padrão adiante', async () => {
    const { ids, repo } = await withEnvironments();
    await tap(`environment-${ids.home}`);
    expect(screen.queryByTestId('environment-set-default')).toBeNull();
    await tap('environment-delete');
    expect(screen.getByTestId('environment-delete-confirm')).toHaveTextContent(
      /treinos e o histórico continuam/,
    );
    await tap('environment-delete-no');
    expect(repo().get(ids.home)).not.toBeNull();
    await tap('environment-delete');
    await tap('environment-delete-yes');
    expect(repo().get(ids.home)).toBeNull();
    expect(repo().getDefault()?.id).toBe(ids.square);
    expect(screen.queryByTestId(`environment-${ids.home}`)).toBeNull();
  });

  it('ONB-11: o primeiro ambiente cadastrado pelo Perfil vira o padrão (decisão 72)', async () => {
    const data = fakeDataRuntime();
    const { db } = await open(data, '/profile');
    expect(screen.getByText('Nenhum ambiente cadastrado.')).toBeOnTheScreen();
    await tap('environment-add');
    await tap('environment-type-home');
    await tap('environment-save');
    const repo = createEnvironmentsRepository({
      db: db(),
      userId: ANA.id,
      now: () => '',
      newId: () => '',
    });
    expect(repo.getDefault()?.name).toBe('Casa');
  });
});
