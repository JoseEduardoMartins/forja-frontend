import { fireEvent, render, screen, within } from '@testing-library/react-native';

import { EmptyState, ErrorState, LoadingState } from './StateViews';

describe('estados de tela', () => {
  it('UI-05: carregamento é anunciado ao leitor de tela', async () => {
    await render(<LoadingState label="Carregando seu treino…" />);
    expect(screen.getByRole('progressbar', { name: 'Carregando seu treino…' })).toBeOnTheScreen();
  });

  it('UI-05: carregamento usa um rótulo padrão em português', async () => {
    await render(<LoadingState />);
    expect(screen.getByRole('progressbar', { name: 'Carregando…' })).toBeOnTheScreen();
  });

  it('UI-05: vazio mostra título, descrição e ação', async () => {
    const onAction = jest.fn();
    await render(
      <EmptyState
        title="Nenhum treino"
        description="Gere seu primeiro treino."
        actionLabel="Gerar treino"
        onAction={onAction}
      />,
    );
    expect(screen.getByRole('header', { name: 'Nenhum treino' })).toBeOnTheScreen();
    expect(screen.getByText('Gere seu primeiro treino.')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Gerar treino' }));
    expect(onAction).toHaveBeenCalledTimes(1);
  });

  it('UI-05: vazio sem ação não mostra botão', async () => {
    await render(<EmptyState title="Nada por aqui" actionLabel="Sem handler" />);
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('UI-05: erro é um alerta com título padrão e "Tentar de novo"', async () => {
    const onRetry = jest.fn();
    await render(<ErrorState description="Sem conexão com o servidor." onRetry={onRetry} />);
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent(/Algo deu errado/);
    expect(alert).toHaveTextContent(/Sem conexão com o servidor\./);
    // O botão fica fora do alerta, para continuar focável sozinho pelo leitor de tela.
    expect(within(alert).queryByRole('button')).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Tentar de novo' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('UI-05: erro sem nova tentativa não mostra botão', async () => {
    await render(<ErrorState title="Falhou" />);
    expect(screen.getByRole('alert')).toHaveTextContent('Falhou');
    expect(screen.queryByRole('button')).toBeNull();
  });
});
