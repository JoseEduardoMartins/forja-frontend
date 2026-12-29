import { renderRouter, screen } from 'expo-router/testing-library';

describe('rotas', () => {
  it('abre na aba Hoje', async () => {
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
  ])('abre %s', async (url, title) => {
    await renderRouter('./app', { initialUrl: url });
    expect(screen).toHavePathname(url);
    expect(screen.getByRole('header', { name: title })).toBeOnTheScreen();
  });

  it('mostra a tela de página não encontrada', async () => {
    await renderRouter('./app', { initialUrl: '/nao-existe' });
    expect(screen.getByText('Página não encontrada')).toBeOnTheScreen();
  });
});
