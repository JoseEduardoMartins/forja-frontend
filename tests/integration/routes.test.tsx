import { renderRouter, screen } from 'expo-router/testing-library';

describe('rotas', () => {
  it('NAV-01, UI-07: abre na aba Hoje com o título como cabeçalho', async () => {
    await renderRouter('./app', { initialUrl: '/' });
    expect(screen).toHavePathname('/');
    expect(screen.getByRole('header', { name: 'Hoje' })).toBeOnTheScreen();
  });

  it.each([
    ['/workout', 'Meu treino'],
    ['/history', 'Histórico'],
    ['/profile', 'Perfil'],
    ['/sign-in', 'Entrar'],
    ['/sign-up', 'Criar conta'],
    ['/forgot-password', 'Recuperar senha'],
    ['/onboarding', 'Vamos começar'],
  ])('NAV-01, UI-07: abre %s com o título como cabeçalho', async (url, title) => {
    await renderRouter('./app', { initialUrl: url });
    expect(screen).toHavePathname(url);
    expect(screen.getByRole('header', { name: title })).toBeOnTheScreen();
  });

  it('NAV-02: mostra a tela de página não encontrada', async () => {
    await renderRouter('./app', { initialUrl: '/nao-existe' });
    expect(screen.getByText('Página não encontrada')).toBeOnTheScreen();
  });
});
