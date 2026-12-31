import { act, fireEvent, renderRouter, screen } from 'expo-router/testing-library';

import { healthScreenings } from '../../src/data/local/schema';
import { createOnboardingDraftStore } from '../../src/data/repositories/onboarding-draft';
import { createProfileRepository } from '../../src/data/repositories/profile';
import type { OnboardingAnswers } from '../../src/domain/onboarding/steps';
import { CONSENT_VERSION } from '../../src/domain/profile/consent';
import {
  CLEARANCE_MESSAGE,
  MEDICAL_DISCLAIMER,
  SCREENING_QUESTIONS,
  type ScreeningAnswers,
} from '../../src/domain/profile/screening';
import type { AuthRuntime } from '../../src/features/auth/runtime';
import type { DataRuntime } from '../../src/features/sync/runtime';
import { equipmentId } from '../builders/local-context';
import { ANA, fakeAuthRuntime } from '../support/fake-auth-runtime';
import { fakeDataRuntime } from '../support/fake-data-runtime';

let mockRuntime: AuthRuntime;
jest.mock('@/features/auth/runtime', () => ({ getAuthRuntime: () => mockRuntime }));
let mockData: DataRuntime;
jest.mock('@/features/sync/runtime', () => ({ getDataRuntime: () => mockData }));

const allNo = Object.fromEntries(
  SCREENING_QUESTIONS.map((q) => [q.key, false]),
) as ScreeningAnswers;

/** Respostas dos passos 1 a 9, como se a pessoa já tivesse passado por eles. */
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
  environment: { name: 'Casa', type: 'home', equipment: [{ equipmentId: equipmentId('mat') }] },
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
  return { db, screenings: () => db().select().from(healthScreenings).all() };
}

/** Questionário parado no consentimento, com os passos anteriores respondidos. */
async function atConsent(answers: OnboardingAnswers = answered) {
  const data = fakeDataRuntime({ onboarded: false });
  data.seed(ANA.id, (ctx) => createOnboardingDraftStore(ctx.db).save({ step: 'consent', answers }));
  return open(data);
}

/** Conta com o questionário concluído e, se pedido, uma triagem gravada antes. */
async function onboardedWith(
  screening?: { answers: ScreeningAnswers; version?: string },
  url = '/',
) {
  const data = fakeDataRuntime();
  if (screening) {
    data.seed(ANA.id, (ctx) => {
      const at = ctx.now();
      ctx.db
        .insert(healthScreenings)
        .values({
          id: ctx.newId(),
          userId: ANA.id,
          answers: screening.answers,
          needsClearance: Object.values(screening.answers).some(Boolean),
          clearanceConfirmedAt: null,
          consentVersion: screening.version ?? CONSENT_VERSION,
          consentedAt: at,
          createdAt: at,
          updatedAt: at,
          deletedAt: null,
        })
        .run();
    });
  }
  return open(data, url);
}

const press = async (name: string, role: 'button' | 'radio' = 'button') => {
  await fireEvent.press(screen.getByRole(role, { name }));
  await settle();
};
const title = (name: string) => expect(screen.getByRole('header', { name })).toBeOnTheScreen();

/** Responde as seis perguntas; `yes` diz quais são "Sim". */
async function answerScreening(yes: string[] = []) {
  for (const q of SCREENING_QUESTIONS) {
    await fireEvent.press(
      screen.getByTestId(`screening-${q.key}-${yes.includes(q.key) ? 'yes' : 'no'}`),
    );
  }
  await settle();
}

describe('consentimento e triagem no questionário', () => {
  it('USR-03, ONB-01: o termo vem antes das perguntas, com versão, e aceitar leva à triagem', async () => {
    await atConsent();
    title('Seus dados de saúde');
    expect(screen.getByText('Passo 10 de 11')).toBeOnTheScreen();
    expect(screen.getByText('Versão do termo: saude-v1')).toBeOnTheScreen();
    expect(screen.queryByText(SCREENING_QUESTIONS[0]!.text)).toBeNull();
    await press('Aceito');
    title('Triagem de saúde');
    expect(screen.getByText('Passo 11 de 11')).toBeOnTheScreen();
  });

  it('USR-07: a triagem mostra o aviso de que o app não substitui avaliação médica', async () => {
    await atConsent();
    await press('Aceito');
    expect(screen.getByText(MEDICAL_DISCLAIMER)).toBeOnTheScreen();
    expect(MEDICAL_DISCLAIMER).toBe(
      'Este app não substitui avaliação médica nem acompanhamento de um profissional de educação física.',
    );
  });

  it('USR-08: só conclui com as seis perguntas respondidas', async () => {
    await atConsent();
    await press('Aceito');
    expect(screen.getByRole('button', { name: 'Concluir' })).toBeDisabled();
    for (const q of SCREENING_QUESTIONS.slice(0, -1)) {
      await fireEvent.press(screen.getByTestId(`screening-${q.key}-no`));
    }
    await settle();
    expect(screen.getByRole('button', { name: 'Concluir' })).toBeDisabled();
    await fireEvent.press(screen.getByTestId(`screening-${SCREENING_QUESTIONS.at(-1)!.key}-no`));
    await settle();
    expect(screen.getByRole('button', { name: 'Concluir' })).toBeEnabled();
  });

  it('ONB-09: concluir com tudo "Não" abre Hoje sem bloqueio e grava a triagem com o aceite', async () => {
    const { db, screenings } = await atConsent();
    await press('Aceito');
    await answerScreening();
    await press('Concluir');
    expect(screen).toHavePathname('/');
    title('Hoje');
    expect(screen.queryByTestId('health-gate')).toBeNull();
    const ctx = { db: db(), userId: ANA.id, now: () => '', newId: () => '' };
    expect(createProfileRepository(ctx).get()!.onboardingCompletedAt).not.toBeNull();
    expect(screenings()).toEqual([
      expect.objectContaining({
        answers: allNo,
        needsClearance: false,
        consentVersion: 'saude-v1',
      }),
    ]);
  });

  it('USR-02: um "Sim" conclui, e Hoje mostra a liberação pendente (decisão 70)', async () => {
    await atConsent();
    await press('Aceito');
    await answerScreening(['chest_pain']);
    await press('Concluir');
    title('Hoje');
    expect(screen.getByText('Liberação médica pendente')).toBeOnTheScreen();
    expect(screen.getByText(CLEARANCE_MESSAGE)).toBeOnTheScreen();
  });

  it('ONB-10: "Não aceito" conclui sem gravar saúde, e Hoje pede a triagem', async () => {
    const { screenings } = await atConsent();
    await fireEvent.press(screen.getByTestId('consent-decline'));
    await settle();
    title('Hoje');
    expect(screen.getByText('Falta a triagem de saúde')).toBeOnTheScreen();
    expect(
      screen.getByText('Responda à triagem de saúde antes de gerar um treino.'),
    ).toBeOnTheScreen();
    expect(screenings()).toEqual([]);
  });

  it('ONB-09: se a conclusão falhar, a mensagem aparece e o questionário continua aberto', async () => {
    await atConsent({
      ...answered,
      environment: {
        name: 'Casa',
        type: 'home',
        equipment: [{ equipmentId: '00000000-0000-4000-8000-0000000000ff' }],
      },
    });
    await press('Aceito');
    await answerScreening();
    await press('Concluir');
    title('Triagem de saúde');
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Não foi possível concluir. Volte, confira as respostas e tente de novo.',
    );
  });
});

describe('triagem depois do questionário', () => {
  it('USR-02: "Já tenho liberação" pede confirmação; cancelar mantém o bloqueio', async () => {
    const { screenings } = await onboardedWith({ answers: { ...allNo, chest_pain: true } });
    await press('Já tenho liberação');
    expect(
      screen.getByText('Confirme só se um médico liberou você para fazer exercícios físicos.'),
    ).toBeOnTheScreen();
    await press('Cancelar');
    expect(screen.getByText('Liberação médica pendente')).toBeOnTheScreen();
    expect(screenings()[0]!.clearanceConfirmedAt).toBeNull();

    await press('Já tenho liberação');
    await press('Confirmar liberação');
    expect(screen.queryByTestId('health-gate')).toBeNull();
    expect(screenings()[0]!.clearanceConfirmedAt).not.toBeNull();
  });

  it('ONB-10: quem recusou responde depois por Hoje: termo, perguntas e Hoje sem bloqueio', async () => {
    const { screenings } = await onboardedWith();
    await press('Responder triagem');
    title('Seus dados de saúde');
    await press('Aceito');
    title('Triagem de saúde');
    expect(screen.getByRole('button', { name: 'Salvar triagem' })).toBeDisabled();
    await answerScreening();
    await press('Salvar triagem');
    title('Hoje');
    expect(screen.queryByTestId('health-gate')).toBeNull();
    expect(screenings()).toHaveLength(1);
  });

  it('ONB-10: recusar de novo volta sem gravar nada', async () => {
    const { screenings } = await onboardedWith();
    await press('Responder triagem');
    await press('Não aceito');
    title('Hoje');
    expect(screen.getByText('Falta a triagem de saúde')).toBeOnTheScreen();
    expect(screenings()).toEqual([]);
  });

  it('USR-10: termo de versão antiga bloqueia; aceitar o novo e responder cria outro registro', async () => {
    const { screenings } = await onboardedWith({ answers: allNo, version: 'saude-v0' });
    expect(screen.getByText('O termo de saúde mudou')).toBeOnTheScreen();
    await press('Ler e aceitar');
    title('Seus dados de saúde');
    await press('Aceito');
    await answerScreening();
    await press('Salvar triagem');
    title('Hoje');
    expect(screen.queryByTestId('health-gate')).toBeNull();
    expect(
      screenings()
        .map((s) => s.consentVersion)
        .sort(),
    ).toEqual(['saude-v0', 'saude-v1']);
  });

  it('USR-02: refazer pelo Perfil, com o termo atual, vai direto às perguntas e guarda as duas', async () => {
    const { screenings } = await onboardedWith({ answers: allNo }, '/profile');
    title('Perfil');
    expect(screen.getByText('Triagem respondida em 10/03/2027.')).toBeOnTheScreen();
    await press('Refazer triagem');
    title('Triagem de saúde');
    await answerScreening(['recent_surgery_or_injury']);
    await press('Salvar triagem');
    title('Perfil');
    expect(screen.getByText('Aguardando liberação médica.')).toBeOnTheScreen();
    expect(screenings()).toHaveLength(2);
  });

  it('USR-02: cancelar o refazer não grava nada', async () => {
    const { screenings } = await onboardedWith({ answers: allNo }, '/profile');
    await press('Refazer triagem');
    await answerScreening(['chest_pain']);
    await press('Cancelar');
    title('Perfil');
    expect(screenings()).toHaveLength(1);
  });

  it('USR-08: no Perfil, sem triagem, o botão é "Responder triagem"', async () => {
    await onboardedWith(undefined, '/profile');
    expect(screen.getByText('Você ainda não respondeu à triagem de saúde.')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Responder triagem' })).toBeOnTheScreen();
  });
});
