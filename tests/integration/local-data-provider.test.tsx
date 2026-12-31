import { act, render, screen } from '@testing-library/react-native';
import { useEffect } from 'react';
import { Text } from 'react-native';

import { LOCAL_CHANGE_DELAY_MS } from '../../src/data/sync/scheduler';
import { AuthProvider } from '../../src/features/auth/AuthProvider';
import {
  LocalDataGate,
  LocalDataProvider,
  useLocalData,
  useOnboardingGate,
  type LocalData,
} from '../../src/features/sync/LocalDataProvider';
import { ANA, fakeAuthRuntime } from '../support/fake-auth-runtime';
import { fakeDataRuntime } from '../support/fake-data-runtime';

const BRUNO = {
  id: '0b0b0b0b-0000-4000-8000-00000000000b',
  email: 'bruno@exemplo.test',
  password: 'senha-do-bruno',
};

let current: LocalData | null = null;
const keep = (data: LocalData) => {
  current = data;
};
function Probe({ onData }: { onData: (data: LocalData) => void }) {
  const data = useLocalData();
  useEffect(() => onData(data));
  return <Text testID="probe">{data.userId}</Text>;
}

async function settle() {
  for (let i = 0; i < 20; i++) await act(async () => Promise.resolve());
}

function GateProbe() {
  return <Text testID="gate">{useOnboardingGate()}</Text>;
}

async function mount({ onboarded = true }: { onboarded?: boolean } = {}) {
  const auth = await fakeAuthRuntime({ signedIn: true });
  auth.server.addUser(BRUNO);
  const data = fakeDataRuntime({ onboarded });
  await render(
    <AuthProvider runtime={auth.runtime}>
      <LocalDataProvider runtime={data.runtime}>
        <GateProbe />
        <LocalDataGate>
          <Probe onData={keep} />
        </LocalDataGate>
      </LocalDataProvider>
    </AuthProvider>,
  );
  await screen.findByTestId('probe');
  await settle();
  return { auth, data, local: () => current! };
}

const completedProfile = (at: string) => ({
  name: 'Ana',
  birthDate: '1990-05-20',
  heightCm: 165,
  experienceLevel: 'beginner' as const,
  onboardingCompletedAt: at,
});

describe('dados do aparelho no app', () => {
  it('ONB-03: concluir o questionário neste aparelho libera as abas na hora', async () => {
    const { local } = await mount({ onboarded: false });
    expect(screen.getByTestId('gate')).toHaveTextContent('pending');
    await act(async () => {
      local().repositories.profile.save(completedProfile('2027-03-10T12:00:00.000Z'));
    });
    expect(screen.getByTestId('gate')).toHaveTextContent('done');
  });

  it('ONB-03: questionário concluído em outro aparelho libera as abas ao sincronizar', async () => {
    const { data, local } = await mount({ onboarded: false });
    expect(screen.getByTestId('gate')).toHaveTextContent('pending');
    const at = '2027-03-09T10:00:00.000Z';
    const row = {
      user_id: ANA.id,
      name: 'Ana',
      birth_date: '1990-05-20',
      height_cm: 165,
      sex: null,
      experience_level: 'beginner',
      onboarding_completed_at: at,
      created_at: at,
      updated_at: at,
      deleted_at: null,
    };
    data.scripted.handlers.pull = (table) =>
      table === 'profiles'
        ? { rows: [row], has_more: false, next: { updated_at: at, key: [ANA.id] } }
        : { rows: [], has_more: false, next: null };
    await act(async () => {
      await local().syncNow();
    });
    await settle();
    expect(screen.getByTestId('gate')).toHaveTextContent('done');
  });

  it('SIN-20: gravar pela tela envia poucos segundos depois, juntando as gravações', async () => {
    const { data, local } = await mount();
    await act(async () => {
      local().repositories.environments.create({ name: 'Casa', type: 'home' });
      local().repositories.environments.create({ name: 'Praça', type: 'outdoor' });
    });
    expect(local().sync.pending).toBe(2);
    expect(data.accepted).toHaveLength(0);

    await act(async () => data.timers.advance(LOCAL_CHANGE_DELAY_MS));
    await settle();
    expect(data.accepted).toHaveLength(2);
    expect(data.scripted.pushes.filter((batch) => batch.length > 0)).toHaveLength(1);
    expect(local().sync.pending).toBe(0);
  });

  it('SIN-13: outra conta abre outro banco; o da primeira fica intacto e fechado', async () => {
    const { auth, data, local } = await mount();
    await act(async () => {
      local().repositories.environments.create({ name: 'Casa da Ana', type: 'home' });
    });
    const anaFile = data.files.get(ANA.id)!;

    await act(async () => {
      await auth.runtime.service.signIn(BRUNO.email, BRUNO.password);
    });
    await settle();
    expect(screen.getByTestId('probe')).toHaveTextContent(BRUNO.id);
    expect(local().repositories.environments.list()).toEqual([]);
    expect(anaFile.open).toBe(false);
    expect(data.files.get(BRUNO.id)?.open).toBe(true);
    expect(data.deleted).toEqual([]);

    await act(async () => {
      await auth.runtime.service.signIn(ANA.email, ANA.password);
    });
    await settle();
    expect(
      local()
        .repositories.environments.list()
        .map((e) => e.name),
    ).toEqual(['Casa da Ana']);
  });

  it('SIN-24: sair fecha o banco antes de apagar o arquivo e volta para sem conta', async () => {
    const { auth, data, local } = await mount();
    await act(async () => local().signOut());
    await settle();
    // O falso recusa apagar um banco ainda aberto.
    expect(data.deleted).toEqual([ANA.id]);
    expect(auth.runtime.service.getState()).toEqual({ status: 'signed_out' });
    expect(screen.queryByTestId('probe')).toBeNull();
  });
});
