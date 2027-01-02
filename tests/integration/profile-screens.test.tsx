import { act, fireEvent, renderRouter, screen } from 'expo-router/testing-library';

import type { LocalContext } from '../../src/data/local/context';
import { syncOutbox } from '../../src/data/local/schema';
import { createBodyMeasurementsRepository } from '../../src/data/repositories/body-measurements';
import { createEnvironmentsRepository } from '../../src/data/repositories/environments';
import { createPlansRepository } from '../../src/data/repositories/plans';
import {
  createPreferencesRepository,
  createProfileRepository,
} from '../../src/data/repositories/profile';
import type { AuthRuntime } from '../../src/features/auth/runtime';
import type { DataRuntime } from '../../src/features/sync/runtime';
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

/** Ana já concluiu o questionário: 72,5 kg, 3 dias de 45 minutos, força, e um plano da Academia. */
async function open(url: string) {
  const data = fakeDataRuntime();
  data.seed(ANA.id, (ctx) => {
    createBodyMeasurementsRepository(ctx).add({
      weightKg: 72.5,
      measuredAt: '2027-03-01T10:00:00.000Z',
    });
    createPreferencesRepository(ctx).save({
      goal: 'strength',
      daysPerWeek: 3,
      sessionMinutes: 45,
      trainingStyle: 'balanced',
      priorityMuscleIds: [],
    });
    const gym = createEnvironmentsRepository(ctx).create({
      name: 'Academia',
      type: 'gym',
      isDefault: true,
    });
    createPlansRepository(ctx).createManual({ days: 3, environmentId: gym.id });
  });
  const auth = await fakeAuthRuntime({ signedIn: true });
  mockRuntime = auth.runtime;
  mockData = data.runtime;
  await renderRouter('./app', { initialUrl: url });
  try {
    await screen.findAllByRole('header');
  } catch (e) {
    console.warn(JSON.stringify(screen.toJSON()).slice(0, 1500));
    throw e;
  }
  await settle();
  const ctx = (): LocalContext => ({
    db: data.files.get(ANA.id)!.db,
    userId: ANA.id,
    now: () => '2027-03-10T12:00:00.000Z',
    newId: () => 'nao-usado',
  });
  return {
    data,
    auth,
    profile: () => createProfileRepository(ctx()).get(),
    weights: () =>
      createBodyMeasurementsRepository(ctx())
        .list()
        .map((m) => m.weightKg),
    preferences: () => createPreferencesRepository(ctx()).get(),
    plan: () => createPlansRepository(ctx()).active(),
    /** Itens na fila de envio. */
    outbox: () => data.files.get(ANA.id)!.db.select().from(syncOutbox).all().length,
    /** A rede cai (ou volta) para o app e para o servidor de acesso. */
    async setOnline(online: boolean) {
      await act(async () => {
        data.setOnline(online);
        auth.setOnline(online);
      });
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
const text = (testID: string) => screen.getByTestId(testID);

describe('perfil: dados e preferências', () => {
  it('USR-13: o Perfil mostra os dados e o peso atual', async () => {
    await open('/profile');
    expect(text('profile-data-0')).toHaveTextContent('Ana, 36 anos');
    expect(text('profile-data-1')).toHaveTextContent('Altura: 165 cm');
    expect(text('profile-data-2')).toHaveTextContent('Peso: 72,5 kg');
  });

  it('USR-13: editar abre preenchido; peso novo entra como medida nova e guarda a anterior', async () => {
    const app = await open('/profile');
    await tap('profile-edit');
    expect(text('profile-name').props.value).toBe('Ana');
    expect(text('profile-birth-date').props.value).toBe('20/05/1990');
    expect(text('profile-weight').props.value).toBe('72,5');
    await type('profile-name', 'Ana Maria');
    await type('profile-weight', '71,8');
    await tap('profile-save');
    expect(app.profile()).toMatchObject({ name: 'Ana Maria', birthDate: '1990-05-20' });
    expect(app.weights()).toEqual([71.8, 72.5]);
    expect(text('profile-data-0')).toHaveTextContent('Ana Maria, 36 anos');
    expect(text('profile-data-2')).toHaveTextContent('Peso: 71,8 kg');
  });

  it('USR-13: salvar sem mudar o peso não cria medida', async () => {
    const app = await open('/profile-data');
    await type('profile-height', '166');
    await tap('profile-save');
    expect(app.profile()!.heightCm).toBe(166);
    expect(app.weights()).toEqual([72.5]);
  });

  it('USR-13: salvar sem mudar nada não põe nada na fila', async () => {
    const app = await open('/profile-data');
    const before = app.outbox();
    await tap('profile-save');
    expect(app.outbox()).toBe(before);
    expect(app.weights()).toEqual([72.5]);
  });

  it('USR-01: menor de 18 anos não salva, com a mensagem do questionário', async () => {
    const app = await open('/profile-data');
    await type('profile-birth-date', '11/03/2009');
    await tap('profile-save');
    expect(
      screen.getByText('O Forja é para maiores de 18 anos. Confira a data de nascimento.'),
    ).toBeTruthy();
    expect(app.profile()!.birthDate).toBe('1990-05-20');
    await type('profile-birth-date', '10/03/2009');
    await tap('profile-save');
    expect(app.profile()!.birthDate).toBe('2009-03-10');
  });

  it('USR-13: preferências mudadas avisam para gerar um treino novo e não trocam o plano', async () => {
    const app = await open('/profile');
    const before = app.plan();
    await tap('preferences-edit');
    await fireEvent.press(screen.getByRole('radio', { name: '4 dias' }));
    await fireEvent.press(screen.getByRole('radio', { name: 'Intermediário' }));
    await settle();
    await tap('preferences-save');
    expect(text('preferences-notice')).toHaveTextContent(
      'Seu treino atual continua o mesmo. Para usar as novas preferências, gere um treino novo em Meu treino.',
    );
    expect(app.preferences()).toMatchObject({ daysPerWeek: 4, sessionMinutes: 45 });
    expect(app.profile()!.experienceLevel).toBe('intermediate');
    expect(app.plan()).toEqual(before);
    await tap('preferences-to-workout');
    expect(screen.getAllByText('Meu treino').length).toBeGreaterThan(0);
    expect(screen.queryByTestId('preferences-notice')).toBeNull();
  });

  it('USR-13: sem mudar nada, salvar fecha sem aviso', async () => {
    const app = await open('/profile');
    const before = app.preferences();
    await tap('preferences-edit');
    await tap('preferences-save');
    expect(screen.queryByTestId('preferences-notice')).toBeNull();
    expect(text('profile-data-section')).toBeTruthy();
    expect(app.preferences()).toEqual(before);
  });
});

describe('perfil: exportar e excluir', () => {
  it('USR-09: exportar sem internet compartilha um JSON com os dados da conta, uma vez no toque duplo', async () => {
    const app = await open('/profile');
    await app.setOnline(false);
    await pressTwiceAtOnce(text('export-data'));
    await settle();
    expect(app.data.sharing.calls).toBe(1);
    const [file] = app.data.sharing.files;
    expect(file!.fileName).toBe('forja-dados-2027-03-10.json');
    expect(file!.mimeType).toBe('application/json');
    const doc = JSON.parse(file!.text);
    expect(doc.format).toBe('forja-dados');
    expect(doc.tables.profiles[0]).toMatchObject({ user_id: ANA.id, name: 'Ana' });
    expect(doc.tables.body_measurements.map((m: { weight_kg: number }) => m.weight_kg)).toEqual([
      72.5,
    ]);
  });

  it.each([
    [
      'sem opção de compartilhar',
      'available',
      false,
      'Este aparelho não permite compartilhar arquivos.',
    ],
    ['falha ao gravar', 'fail', true, 'Não foi possível montar o arquivo. Tente de novo.'],
  ] as const)('USR-09, SEG-08: %s mostra o motivo', async (_case, key, value, message) => {
    const app = await open('/profile');
    app.data.sharing[key] = value;
    const errors = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      await tap('export-data');
      expect(text('export-message')).toHaveTextContent(message);
      // Só a falha vira registro, sem nada dos dados.
      expect(errors.mock.calls).toEqual(key === 'fail' ? [['[forja] export.failed {}']] : []);
    } finally {
      errors.mockRestore();
    }
  });

  it('USR-12: excluir só libera depois de digitar EXCLUIR e avisa o que não foi enviado', async () => {
    const app = await open('/profile');
    await app.setOnline(false);
    // Alteração feita sem internet: fica na fila.
    await tap('profile-edit');
    await type('profile-weight', '70');
    await tap('profile-save');
    await tap('delete-account');
    expect(text('delete-unsent')).toHaveTextContent(
      '1 alteração ainda não foi enviada e será perdida.',
    );
    expect(text('delete-submit')).toBeDisabled();
    await type('delete-confirmation', 'excluir');
    expect(text('delete-offline')).toHaveTextContent(
      'Excluir a conta precisa de internet. Conecte-se e tente de novo.',
    );
    expect(text('delete-submit')).toBeDisabled();
    await app.setOnline(true);
    expect(screen.queryByTestId('delete-offline')).toBeNull();
    expect(text('delete-submit')).toBeEnabled();
    await type('delete-confirmation', 'EXCLUI');
    expect(text('delete-submit')).toBeDisabled();
  });

  it('USR-12: recusa do servidor mantém a conta e o aparelho, com a mensagem', async () => {
    const app = await open('/delete-account');
    app.auth.server.refuseDeletion();
    await type('delete-confirmation', 'EXCLUIR');
    await tap('delete-submit');
    expect(text('delete-message')).toHaveTextContent(
      'Não foi possível excluir a conta. Tente de novo.',
    );
    expect(app.auth.server.hasUser(ANA.email)).toBe(true);
    expect(app.data.deleted).toEqual([]);
    expect(app.profile()!.name).toBe('Ana');
  });

  it('USR-12: a rede caindo no meio dá a mensagem de internet, sem apagar nada', async () => {
    const app = await open('/delete-account');
    await type('delete-confirmation', 'EXCLUIR');
    app.auth.server.setOnline(false);
    await tap('delete-submit');
    expect(text('delete-message')).toHaveTextContent(
      'Excluir a conta precisa de internet. Conecte-se e tente de novo.',
    );
    expect(app.auth.server.hasUser(ANA.email)).toBe(true);
    expect(app.data.deleted).toEqual([]);
  });

  it('USR-12: confirmada, a conta sai do servidor, o aparelho é apagado e o app volta para entrar', async () => {
    const app = await open('/profile');
    await tap('export-data');
    expect(app.data.sharing.files).toHaveLength(1);
    await tap('delete-account');
    await type('delete-confirmation', 'EXCLUIR');
    await pressTwiceAtOnce(text('delete-submit'));
    await settle();
    expect(app.auth.server.hasUser(ANA.email)).toBe(false);
    expect(app.auth.server.calls.filter((c) => c.includes('delete_my_account'))).toHaveLength(1);
    expect(app.data.deleted).toEqual([ANA.id]);
    expect(app.data.files.has(ANA.id)).toBe(false);
    // O arquivo exportado não fica no cache.
    expect(app.data.sharing.files).toEqual([]);
    expect((await screen.findAllByText('Entrar')).length).toBeGreaterThan(0);
  });

  it('USR-14: sair também apaga o arquivo exportado', async () => {
    const app = await open('/profile');
    await tap('export-data');
    const removed = app.data.sharing.removed;
    await tap('sign-out');
    await tap('sign-out-confirm-button');
    expect(app.data.sharing.removed).toBe(removed + 1);
    expect(app.data.sharing.files).toEqual([]);
    expect(app.data.deleted).toEqual([ANA.id]);
  });
});
