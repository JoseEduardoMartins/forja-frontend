import { fireEvent, render, screen } from '@testing-library/react-native';

import { Button } from '@/ui';

describe('Button', () => {
  it('expõe papel e rótulo para o leitor de tela e dispara onPress', async () => {
    const onPress = jest.fn();
    await render(<Button label="Começar" onPress={onPress} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Começar' }));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('não dispara quando desabilitado e informa o estado', async () => {
    const onPress = jest.fn();
    await render(<Button label="Salvar" disabled onPress={onPress} />);
    const button = screen.getByRole('button', { name: 'Salvar' });
    expect(button).toBeDisabled();
    await fireEvent.press(button);
    expect(onPress).not.toHaveBeenCalled();
  });

  it('marca como ocupado durante o carregamento', async () => {
    await render(<Button label="Enviar" loading />);
    expect(screen.getByRole('button', { name: 'Enviar' })).toBeBusy();
  });
});
