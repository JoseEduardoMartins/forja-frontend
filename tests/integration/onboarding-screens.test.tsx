import { act, fireEvent, renderRouter, screen } from 'expo-router/testing-library';
import { BackHandler } from 'react-native';

import { createOnboardingDraftStore } from '../../src/data/repositories/onboarding-draft';
import { pendingItems } from '../../src/data/sync/outbox';
import type { AuthRuntime } from '../../src/features/auth/runtime';
import type { DataRuntime } from '../../src/features/sync/runtime';
import { ANA, fakeAuthRuntime } from '../support/fake-auth-runtime';
import { fakeDataRuntime } from '../support/fake-data-runtime';

let mockRuntime: AuthRuntime;
jest.mock('@/features/auth/runtime', () => ({ getAuthRuntime: () => mockRuntime }));
let mockData: DataRuntime;
jest.mock('@/features/sync/runtime', () => ({ getDataRuntime: () => mockData }));

async function settle() {
  for (let i = 0; i < 20; i++) await act(async () => Promise.resolve());
}

/** Abre o app conectado como Ana, sem o questionário concluído (relógio: 10/03/2027). */
async function openOnboarding(data = fakeDataRuntime({ onboarded: false })) {
  mockRuntime = (await fakeAuthRuntime({ signedIn: true })).runtime;
  mockData = data.runtime;
  const view = await renderRouter('./app', { initialUrl: '/' });
  await screen.findAllByRole('header');
  await settle();
  const draft = () => createOnboardingDraftStore(data.files.get(ANA.id)!.db).get();
  return { data, draft, view };
}

const type = async (testID: string, text: string) =>
  fireEvent.changeText(screen.getByTestId(testID), text);
const press = async (name: string, role: 'button' | 'radio' | 'checkbox' = 'button') => {
  await fireEvent.press(screen.getByRole(role, { name }));
  await settle();
};
const title = (name: string) => expect(screen.getByRole('header', { name })).toBeOnTheScreen();

async function fillProfile(birthDate = '20/05/1990') {
  await type('profile-name', 'Ana');
  await type('profile-birth-date', birthDate);
  await type('profile-height', '165');
  await type('profile-weight', '62,5');
}

describe('questionário', () => {
  it('ONB-01: passa por dados, objetivo, nível, dias, duração, estilo, prioridades e limitações', async () => {
    const { draft } = await openOnboarding();
    title('Vamos começar');
    expect(screen.getByText('Passo 1 de 11')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Voltar' })).toBeNull();

    await fillProfile();
    await press('Continuar');
    title('Qual é o seu objetivo?');
    expect(screen.getByText('Passo 2 de 11')).toBeOnTheScreen();
    await press('Hipertrofia', 'radio');
    await press('Continuar');
    title('Qual é a sua experiência com treino?');
    await press('Iniciante', 'radio');
    await press('Continuar');
    title('Quantos dias por semana você quer treinar?');
    await press('3 dias', 'radio');
    await press('Continuar');
    title('Quanto tempo você tem por treino?');
    await press('45 minutos', 'radio');
    await press('Continuar');
    title('Como você prefere treinar?');
    await press('Equilibrado', 'radio');
    await press('Continuar');
    title('Quer dar prioridade a algum músculo?');
    await press('Glúteos', 'checkbox');
    await press('Continuar');
    title('Você tem alguma limitação ou dor?');
    await press('Joelho', 'checkbox');
    await press('Continuar');
    title('Onde você vai treinar?');
    expect(screen.getByText('Passo 9 de 11')).toBeOnTheScreen();

    expect(draft()).toEqual({
      step: 'environment',
      answers: {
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
        priorityMuscleIds: [expect.any(String)],
        limitations: ['knee'],
      },
    });
  });

  it('ONB-01: a ordem das prioridades é alfabética e mostra os 11 grupos do catálogo', async () => {
    await openOnboarding();
    await fillProfile();
    await press('Continuar');
    for (const [choice] of [['Força'], ['Iniciante'], ['2 dias'], ['30 minutos'], ['Com pesos']]) {
      await press(choice!, 'radio');
      await press('Continuar');
    }
    const names = screen.getAllByRole('checkbox').map((c) => c.props.accessibilityLabel);
    expect(names).toEqual([
      'Abdômen',
      'Bíceps',
      'Costas',
      'Glúteos',
      'Lombar',
      'Ombros',
      'Panturrilhas',
      'Peito',
      'Posteriores de coxa',
      'Quadríceps',
      'Tríceps',
    ]);
  });

  it('ONB-01: Voltar e o Voltar do Android voltam um passo mantendo as respostas', async () => {
    type Listener = Parameters<typeof BackHandler.addEventListener>[1];
    // O React Navigation também ouve o Voltar; o do questionário é o último registrado, e o
    // sistema chama primeiro o último.
    const listeners: Listener[] = [];
    const spy = jest.spyOn(BackHandler, 'addEventListener').mockImplementation((_, handler) => {
      listeners.push(handler);
      return { remove: () => listeners.splice(listeners.indexOf(handler), 1) };
    });
    try {
      await openOnboarding();
      const base = listeners.length;
      await fillProfile();
      await press('Continuar');
      await press('Resistência', 'radio');
      await press('Continuar');
      title('Qual é a sua experiência com treino?');
      expect(listeners).toHaveLength(base + 1);

      let handled: boolean | null | undefined;
      await act(async () => {
        handled = listeners.at(-1)!({} as Parameters<Listener>[0]);
      });
      await settle();
      expect(handled).toBe(true);
      title('Qual é o seu objetivo?');
      expect(screen.getByRole('radio', { name: 'Resistência' })).toBeChecked();

      await press('Voltar');
      title('Vamos começar');
      expect(screen.getByTestId('profile-name').props.value).toBe('Ana');
      expect(screen.getByTestId('profile-birth-date').props.value).toBe('20/05/1990');
      expect(screen.getByTestId('profile-weight').props.value).toBe('62,5');
      // No primeiro passo, o Voltar do Android fica com o sistema.
      expect(listeners).toHaveLength(base);
    } finally {
      spy.mockRestore();
    }
  });

  it('ONB-02: fechar e abrir o app retoma no passo onde parou, com as respostas', async () => {
    const data = fakeDataRuntime({ onboarded: false });
    const first = await openOnboarding(data);
    await fillProfile();
    await press('Continuar');
    await press('Força', 'radio');
    await press('Continuar');
    await press('Avançado', 'radio');
    first.view.unmount();

    const again = await openOnboarding(data);
    title('Qual é a sua experiência com treino?');
    expect(screen.getByRole('radio', { name: 'Avançado' })).toBeChecked();
    expect(again.draft().answers.goal).toBe('strength');
  });

  it('ONB-02: o questionário em andamento não vai para a fila de sincronização', async () => {
    const { data } = await openOnboarding();
    await fillProfile();
    await press('Continuar');
    await press('Força', 'radio');
    expect(pendingItems(data.files.get(ANA.id)!.db)).toEqual([]);
    expect(data.accepted).toEqual([]);
  });

  it('ONB-04: menor de 18 anos fica no passo dos dados, e corrigir a data libera', async () => {
    const { draft } = await openOnboarding();
    await fillProfile('11/03/2009');
    await press('Continuar');
    title('Vamos começar');
    expect(
      screen.getByText('O Forja é para maiores de 18 anos. Confira a data de nascimento.'),
    ).toBeOnTheScreen();
    expect(draft().step).toBe('profile');

    await type('profile-birth-date', '10/03/2009');
    expect(screen.queryByText(/maiores de 18 anos/)).toBeNull();
    await press('Continuar');
    title('Qual é o seu objetivo?');
  });

  it('ONB-07: dados inválidos mostram todos os erros, anunciados ao leitor de tela', async () => {
    await openOnboarding();
    await type('profile-birth-date', '31/04/1990');
    await type('profile-height', '300');
    await type('profile-weight', 'abc');
    await press('Continuar');
    title('Vamos começar');
    const alerts = screen.getAllByRole('alert').map((a) => a.props.children);
    expect(alerts).toEqual([
      'Informe seu nome.',
      'Use o formato DD/MM/AAAA.',
      'Informe a altura em centímetros, entre 50 e 260.',
      'Informe o peso em quilos, maior que 0 e menor que 500.',
    ]);
  });

  it('ONB-07: a data ganha as barras enquanto digita', async () => {
    await openOnboarding();
    await type('profile-birth-date', '2005');
    expect(screen.getByTestId('profile-birth-date').props.value).toBe('20/05');
  });

  it('ONB-08: sem escolha, Continuar fica desabilitado; prioridades podem ficar em branco', async () => {
    const { draft } = await openOnboarding();
    await fillProfile();
    await press('Continuar');
    expect(screen.getByRole('button', { name: 'Continuar' })).toBeDisabled();
    for (const choice of [
      'Saúde geral',
      'Intermediário',
      '4 dias',
      '60 minutos',
      'Peso do corpo',
    ]) {
      expect(screen.getByRole('button', { name: 'Continuar' })).toBeDisabled();
      await press(choice, 'radio');
      await press('Continuar');
    }
    title('Quer dar prioridade a algum músculo?');
    expect(screen.getByRole('button', { name: 'Continuar' })).toBeEnabled();
    await press('Continuar');
    title('Você tem alguma limitação ou dor?');
    expect(draft().answers.priorityMuscleIds).toEqual([]);
  });

  it('ONB-08: "Nenhuma limitação" vale como resposta e exclui as áreas', async () => {
    const { draft } = await openOnboarding();
    await fillProfile();
    await press('Continuar');
    for (const choice of ['Força', 'Iniciante', '3 dias', '45 minutos', 'Equilibrado']) {
      await press(choice, 'radio');
      await press('Continuar');
    }
    await press('Continuar');
    title('Você tem alguma limitação ou dor?');
    expect(screen.getByRole('button', { name: 'Continuar' })).toBeDisabled();

    await press('Joelho', 'checkbox');
    await press('Punho', 'checkbox');
    await press('Nenhuma limitação', 'checkbox');
    expect(screen.getByRole('checkbox', { name: 'Nenhuma limitação' })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'Joelho' })).not.toBeChecked();
    expect(draft().answers.limitations).toEqual([]);

    await press('Quadril', 'checkbox');
    expect(screen.getByRole('checkbox', { name: 'Nenhuma limitação' })).not.toBeChecked();
    expect(draft().answers.limitations).toEqual(['hip']);

    await press('Quadril', 'checkbox');
    expect(screen.getByRole('button', { name: 'Continuar' })).toBeDisabled();

    await press('Nenhuma limitação', 'checkbox');
    await press('Continuar');
    title('Onde você vai treinar?');
    expect(draft().answers.limitations).toEqual([]);
  });
});
