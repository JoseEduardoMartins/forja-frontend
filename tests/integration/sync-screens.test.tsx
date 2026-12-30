import { act, fireEvent, renderRouter, screen } from 'expo-router/testing-library';

import { createEnvironmentsRepository } from '../../src/data/repositories/environments';
import { applyAll } from '../support/scripted-transport';
import type { AuthRuntime } from '../../src/features/auth/runtime';
import type { DataRuntime } from '../../src/features/sync/runtime';
import { ANA, fakeAuthRuntime } from '../support/fake-auth-runtime';
import { fakeDataRuntime } from '../support/fake-data-runtime';

let mockRuntime: AuthRuntime;
jest.mock('@/features/auth/runtime', () => ({ getAuthRuntime: () => mockRuntime }));
let mockData: DataRuntime;
jest.mock('@/features/sync/runtime', () => ({ getDataRuntime: () => mockData }));

type Options = { online?: boolean; unsent?: number };

/** Abre o app já conectado como Ana. `unsent` alterações ficaram na fila de um uso anterior. */
async function openApp(url: string, { online = true, unsent = 0 }: Options = {}) {
  const auth = await fakeAuthRuntime({ signedIn: true });
  const data = fakeDataRuntime();
  mockRuntime = auth.runtime;
  mockData = data.runtime;
  if (unsent > 0) {
    data.seed(ANA.id, (ctx) => {
      const environments = createEnvironmentsRepository(ctx);
      for (let i = 0; i < unsent; i++)
        environments.create({ name: `Lugar ${i + 1}`, type: 'home' });
    });
  }
  data.net.online = online;
  auth.server.setOnline(online);
  await renderRouter('./app', { initialUrl: url });
  await screen.findAllByRole('header');
  await settle();
  const setOnline = async (value: boolean) => {
    await act(async () => {
      auth.setOnline(value);
      data.setOnline(value);
    });
    await settle();
  };
  return { auth, data, setOnline };
}

/**
 * Deixa terminar as promessas da sincronização em andamento. O `renderRouter` liga os
 * temporizadores falsos do Jest, então só as promessas são esvaziadas; o servidor simulado e o
 * SQLite não usam temporizadores.
 */
async function settle() {
  for (let i = 0; i < 20; i++) {
    await act(async () => {
      await Promise.resolve();
    });
  }
}

const press = async (testID: string) => {
  await fireEvent.press(screen.getByTestId(testID));
  await settle();
};
const status = () => screen.getByTestId('sync-status').props.accessibilityLabel as string;
const syncCycles = (data: ReturnType<typeof fakeDataRuntime>) =>
  data.scripted.pulls.filter((p) => p.after === null || p.table === data.scripted.pulls[0]?.table)
    .length;

describe('indicador de sincronização', () => {
  it('SIN-21, SIN-20: ao abrir com internet, sincroniza e mostra "Sincronizado" na tela Hoje', async () => {
    const { data } = await openApp('/');
    expect(data.scripted.pulls.length).toBeGreaterThan(0);
    expect(status()).toBe('Sincronização: Sincronizado');
  });

  it('SIN-21: sem internet, as alterações aparecem como "Salvo neste aparelho"', async () => {
    await openApp('/', { online: false, unsent: 2 });
    expect(status()).toBe('Sincronização: Salvo neste aparelho');
  });

  it('SIN-21: item recusado pelo servidor mostra "Precisa de atenção"', async () => {
    const auth = await fakeAuthRuntime({ signedIn: true });
    const data = fakeDataRuntime();
    data.scripted.handlers.push = (mutations) =>
      mutations.map((m) => ({
        mutation_id: m.mutation_id,
        status: 'rejected' as const,
        code: '23514',
        message: 'violação de regra',
      }));
    data.seed(ANA.id, (ctx) =>
      createEnvironmentsRepository(ctx).create({ name: 'Casa', type: 'home' }),
    );
    mockRuntime = auth.runtime;
    mockData = data.runtime;
    await renderRouter('./app', { initialUrl: '/' });
    await screen.findAllByRole('header');
    await settle();
    expect(status()).toBe('Sincronização: Precisa de atenção');
  });
});

describe('gatilhos no app', () => {
  it('SIN-20: sincroniza ao voltar para o primeiro plano e quando a internet volta', async () => {
    const { data, setOnline } = await openApp('/', { online: false, unsent: 1 });
    expect(status()).toBe('Sincronização: Salvo neste aparelho');
    const before = data.scripted.pushes.length;

    await setOnline(true);
    expect(data.scripted.pushes.length).toBe(before + 1);
    expect(status()).toBe('Sincronização: Sincronizado');

    const cycles = syncCycles(data);
    await act(async () => data.setForeground(false));
    await act(async () => data.setForeground(true));
    await settle();
    expect(syncCycles(data)).toBeGreaterThan(cycles);
  });
});

describe('sincronização no Perfil', () => {
  it('SIN-22: mostra a última sincronização no horário de São Paulo e nada pendente', async () => {
    await openApp('/profile');
    expect(screen.getByTestId('sync-last')).toHaveTextContent(
      'Última sincronização: 10/03/2027, 09:00',
    );
    expect(screen.getByTestId('sync-pending')).toHaveTextContent(
      'Nenhuma alteração esperando envio',
    );
  });

  it('SIN-22: offline mostra as pendências e o aviso; "Sincronizar agora" envia quando há internet', async () => {
    const { data, setOnline } = await openApp('/profile', { online: false, unsent: 3 });
    expect(screen.getByTestId('sync-last')).toHaveTextContent('Ainda não sincronizado');
    expect(screen.getByTestId('sync-pending')).toHaveTextContent('3 alterações esperando envio');
    expect(screen.getByTestId('sync-problem')).toHaveTextContent(/Sem conexão/);

    // A internet volta sem o app saber (sem aviso do sistema): o botão passa na frente da espera.
    data.net.online = true;
    await press('sync-now');
    expect(screen.getByTestId('sync-pending')).toHaveTextContent(
      'Nenhuma alteração esperando envio',
    );
    expect(screen.queryByTestId('sync-problem')).toBeNull();
    expect(status()).toBe('Sincronização: Sincronizado');
    await setOnline(true);
  });

  it('SIN-04, SIN-22: item recusado aparece no Perfil e "Tentar enviar de novo" o reenvia', async () => {
    const auth = await fakeAuthRuntime({ signedIn: true });
    const data = fakeDataRuntime();
    data.scripted.handlers.push = (mutations) =>
      mutations.map((m) => ({
        mutation_id: m.mutation_id,
        status: 'rejected' as const,
        code: '23514',
        message: 'violação de regra',
      }));
    data.seed(ANA.id, (ctx) =>
      createEnvironmentsRepository(ctx).create({ name: 'Casa', type: 'home' }),
    );
    mockRuntime = auth.runtime;
    mockData = data.runtime;
    await renderRouter('./app', { initialUrl: '/profile' });
    await screen.findAllByRole('header');
    await settle();
    expect(screen.getByTestId('sync-blocked')).toHaveTextContent(/1 alteração foi recusada/);

    data.scripted.handlers.push = applyAll;
    await press('sync-retry-blocked');
    expect(screen.queryByTestId('sync-blocked')).toBeNull();
    expect(status()).toBe('Sincronização: Sincronizado');
  });
});

describe('sair', () => {
  it('SIN-24: com pendências, avisa quantas serão perdidas; cancelar mantém conta e dados', async () => {
    const { data, auth } = await openApp('/profile', { online: false, unsent: 2 });
    await press('sign-out');
    expect(screen.getByTestId('sign-out-unsent')).toHaveTextContent(
      '2 alterações ainda não foram para o servidor. Se sair agora, elas serão apagadas deste aparelho e perdidas.',
    );
    await press('sign-out-cancel');
    expect(screen.queryByTestId('sign-out-confirm')).toBeNull();
    expect(data.deleted).toEqual([]);
    expect(auth.secure.values.get('forja.account')).toBe(JSON.stringify({ userId: ANA.id }));
    expect(screen.getByTestId('sync-pending')).toHaveTextContent('2 alterações esperando envio');
  });

  it('SIN-24: oferece sincronizar antes; depois de enviar, sai e apaga o banco do aparelho', async () => {
    const { data, auth } = await openApp('/profile', { online: false, unsent: 1 });
    await press('sign-out');
    expect(screen.getByTestId('sign-out-unsent')).toHaveTextContent(/^1 alteração ainda não foi/);

    data.net.online = true;
    await press('sign-out-sync');
    expect(screen.getByTestId('sign-out-safe')).toHaveTextContent(/Tudo já está no servidor/);
    expect(data.accepted).toHaveLength(1);

    await press('sign-out-confirm-button');
    expect(await screen.findByRole('header', { name: 'Entrar' })).toBeOnTheScreen();
    expect(data.deleted).toEqual([ANA.id]);
    expect(auth.secure.values.has('forja.account')).toBe(false);
  });

  it('SIN-24: sem internet, só apaga as pendências depois da confirmação explícita', async () => {
    const { data, auth } = await openApp('/profile', { online: false, unsent: 1 });
    await press('sign-out');
    expect(data.deleted).toEqual([]);
    await press('sign-out-discard');
    expect(await screen.findByRole('header', { name: 'Entrar' })).toBeOnTheScreen();
    expect(data.deleted).toEqual([ANA.id]);
    expect(auth.secure.values.has('forja.account')).toBe(false);
  });

  it('SIN-24: sem pendências, confirma e sai; ao entrar de novo, o banco começa vazio', async () => {
    const { data } = await openApp('/profile');
    await press('sign-out');
    expect(screen.queryByTestId('sign-out-unsent')).toBeNull();
    await press('sign-out-confirm-button');
    expect(await screen.findByRole('header', { name: 'Entrar' })).toBeOnTheScreen();
    expect(data.deleted).toEqual([ANA.id]);
    expect(data.files.has(ANA.id)).toBe(false);
  });
});
