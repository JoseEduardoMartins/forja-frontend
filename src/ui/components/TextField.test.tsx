import { render, screen } from '@testing-library/react-native';

import { TextField } from './TextField';

describe('TextField', () => {
  it('UI-08: o campo tem o rótulo visível como nome acessível', async () => {
    await render(<TextField label="E-mail" />);
    expect(screen.getByText('E-mail')).toBeOnTheScreen();
    expect(screen.getByLabelText('E-mail')).toBeOnTheScreen();
  });

  it('UI-08: o erro aparece em texto, é anunciado e vira a dica do campo', async () => {
    await render(<TextField label="Senha" error="A senha precisa ter pelo menos 8 caracteres." />);
    expect(screen.getByRole('alert')).toHaveTextContent(
      'A senha precisa ter pelo menos 8 caracteres.',
    );
    expect(screen.getByLabelText('Senha').props.accessibilityHint).toBe(
      'A senha precisa ter pelo menos 8 caracteres.',
    );
  });

  it('UI-08: sem erro, mostra a dica e nenhum alerta', async () => {
    await render(<TextField label="Código" hint="Seis números do e-mail." />);
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByText('Seis números do e-mail.')).toBeOnTheScreen();
  });

  it('UI-08: campo desabilitado informa o estado ao leitor de tela', async () => {
    await render(<TextField label="E-mail" editable={false} />);
    expect(screen.getByLabelText('E-mail')).toBeDisabled();
  });
});
