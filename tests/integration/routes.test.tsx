import { renderRouter, screen } from 'expo-router/testing-library';

import type { AuthRuntime } from '../../src/features/auth/runtime';
import type { DataRuntime } from '../../src/features/sync/runtime';
import { fakeDataRuntime } from '../support/fake-data-runtime';
import { fakeAuthRuntime } from '../support/fake-auth-runtime';

let mockRuntime: AuthRuntime;
jest.mock('@/features/auth/runtime', () => ({ getAuthRuntime: () => mockRuntime }));
let mockData: DataRuntime;
jest.mock('@/features/sync/runtime', () => ({ getDataRuntime: () => mockData }));

async function openApp(url: string, signedIn: boolean, onboarded = true) {
  mockRuntime = (await fakeAuthRuntime({ signedIn })).runtime;
  mockData = fakeDataRuntime({ onboarded }).runtime;
  await renderRouter('./app', { initialUrl: url });
  await screen.findAllByRole('header');
}

describe('rotas', () => {
  it('NAV-01, UI-07: com conta, abre na aba Hoje com o título como cabeçalho', async () => {
    await openApp('/', true);
    expect(screen).toHavePathname('/');
    expect(screen.getByRole('header', { name: 'Hoje' })).toBeOnTheScreen();
  });

  it.each([
    ['/workout', 'Meu treino'],
    ['/history', 'Histórico'],
    ['/profile', 'Perfil'],
  ])('NAV-01, UI-07: com conta, abre %s com o título como cabeçalho', async (url, title) => {
    await openApp(url, true);
    expect(screen).toHavePathname(url);
    expect(screen.getByRole('header', { name: title })).toBeOnTheScreen();
  });

  it.each([
    ['/sign-in', 'Entrar'],
    ['/sign-up', 'Criar conta'],
    ['/forgot-password', 'Recuperar senha'],
  ])('NAV-01, UI-07: sem conta, abre %s com o título como cabeçalho', async (url, title) => {
    await openApp(url, false);
    expect(screen).toHavePathname(url);
    expect(screen.getByRole('header', { name: title })).toBeOnTheScreen();
  });

  it.each(['/', '/workout', '/profile', '/onboarding'])(
    'NAV-03: sem conta, %s leva para Entrar',
    async (url) => {
      await openApp(url, false);
      expect(screen).toHavePathname('/sign-in');
      expect(screen.getByRole('header', { name: 'Entrar' })).toBeOnTheScreen();
    },
  );

  it.each(['/sign-in', '/sign-up', '/forgot-password'])(
    'NAV-03: com conta, %s leva para Hoje',
    async (url) => {
      await openApp(url, true);
      expect(screen).toHavePathname('/');
      expect(screen.getByRole('header', { name: 'Hoje' })).toBeOnTheScreen();
    },
  );

  it('NAV-01, UI-07: com conta e sem questionário, abre /onboarding com o título', async () => {
    await openApp('/onboarding', true, false);
    expect(screen).toHavePathname('/onboarding');
    expect(screen.getByRole('header', { name: 'Vamos começar' })).toBeOnTheScreen();
  });

  it.each(['/', '/workout', '/history', '/profile'])(
    'ONB-03: com conta e sem o questionário concluído, %s leva ao questionário',
    async (url) => {
      await openApp(url, true, false);
      expect(screen).toHavePathname('/onboarding');
      expect(screen.getByRole('header', { name: 'Vamos começar' })).toBeOnTheScreen();
    },
  );

  it('ONB-03: com o questionário concluído, /onboarding leva para Hoje', async () => {
    await openApp('/onboarding', true, true);
    expect(screen).toHavePathname('/');
    expect(screen.getByRole('header', { name: 'Hoje' })).toBeOnTheScreen();
  });

  it('NAV-02: mostra a tela de página não encontrada', async () => {
    mockRuntime = (await fakeAuthRuntime({ signedIn: true })).runtime;
    await renderRouter('./app', { initialUrl: '/nao-existe' });
    expect(await screen.findByText('Página não encontrada')).toBeOnTheScreen();
  });
});
