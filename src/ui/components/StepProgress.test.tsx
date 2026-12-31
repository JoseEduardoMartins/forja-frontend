import { render, screen } from '@testing-library/react-native';

import { StepProgress } from '@/ui';

describe('StepProgress', () => {
  it('UI-11: mostra o passo em texto e expõe a barra com valor para o leitor de tela', async () => {
    await render(<StepProgress current={3} total={11} />);
    expect(screen.getByText('Passo 3 de 11')).toBeOnTheScreen();
    expect(
      screen.getByRole('progressbar', { name: 'Progresso do questionário' }),
    ).toHaveAccessibilityValue({ min: 1, max: 11, now: 3, text: 'Passo 3 de 11' });
  });
});
