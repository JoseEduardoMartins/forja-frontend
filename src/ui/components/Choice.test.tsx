import { fireEvent, render, screen } from '@testing-library/react-native';
import { useState } from 'react';

import { MultiChoice, SingleChoice, ThemeProvider } from '@/ui';

const goals = [
  { value: 'strength', label: 'Força' },
  { value: 'hypertrophy', label: 'Ganho de massa', description: 'Mais volume por músculo' },
  { value: 'endurance', label: 'Resistência', disabled: true },
] as const;
type Goal = (typeof goals)[number]['value'];

function Single({ onChange }: { onChange?: (v: Goal) => void }) {
  const [value, setValue] = useState<Goal | null>(null);
  return (
    <SingleChoice
      label="Objetivo"
      options={goals}
      value={value}
      onChange={(v) => {
        setValue(v);
        onChange?.(v);
      }}
      testID="goal"
    />
  );
}

const areas = [
  { value: 'knee', label: 'Joelho' },
  { value: 'hip', label: 'Quadril' },
  { value: 'wrist', label: 'Punho' },
] as const;
type Area = (typeof areas)[number]['value'];

function Multi({ max }: { max?: number }) {
  const [values, setValues] = useState<Area[]>([]);
  return (
    <MultiChoice
      label="Limitações"
      options={areas}
      values={values}
      onChange={setValues}
      max={max}
      testID="area"
    />
  );
}

describe('escolhas', () => {
  it('UI-09: escolha única tem grupo e opções com papel e nome para o leitor de tela', async () => {
    await render(<Single />, { wrapper: ThemeProvider });
    expect(screen.getByText('Objetivo')).toBeOnTheScreen();
    expect(screen.getAllByRole('radio')).toHaveLength(3);
    expect(screen.getByRole('radio', { name: 'Ganho de massa' }).props.accessibilityHint).toBe(
      'Mais volume por músculo',
    );
  });

  it('UI-09: tocar marca só uma opção, e a marca muda além da cor', async () => {
    const onChange = jest.fn();
    await render(<Single onChange={onChange} />, { wrapper: ThemeProvider });
    expect(screen.getByTestId('goal-strength-mark-off')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('radio', { name: 'Força' }));
    expect(screen.getByRole('radio', { name: 'Força' })).toBeChecked();
    expect(screen.getByTestId('goal-strength-mark-on')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('radio', { name: 'Ganho de massa' }));
    expect(screen.getByRole('radio', { name: 'Força' })).not.toBeChecked();
    expect(screen.getByTestId('goal-strength-mark-off')).toBeOnTheScreen();
    expect(screen.getByRole('radio', { name: 'Ganho de massa' })).toBeChecked();
    expect(onChange).toHaveBeenLastCalledWith('hypertrophy');
  });

  it('UI-09: opção desabilitada informa o estado e não responde', async () => {
    const onChange = jest.fn();
    await render(<Single onChange={onChange} />, { wrapper: ThemeProvider });
    const disabled = screen.getByRole('radio', { name: 'Resistência' });
    expect(disabled).toBeDisabled();
    await fireEvent.press(disabled);
    expect(onChange).not.toHaveBeenCalled();
  });

  it('UI-10: escolha múltipla marca e desmarca cada opção', async () => {
    await render(<Multi />, { wrapper: ThemeProvider });
    await fireEvent.press(screen.getByRole('checkbox', { name: 'Joelho' }));
    await fireEvent.press(screen.getByRole('checkbox', { name: 'Punho' }));
    expect(screen.getByRole('checkbox', { name: 'Joelho' })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'Punho' })).toBeChecked();
    expect(screen.getByTestId('area-knee-mark-on')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('checkbox', { name: 'Joelho' }));
    expect(screen.getByRole('checkbox', { name: 'Joelho' })).not.toBeChecked();
    expect(screen.getByTestId('area-knee-mark-off')).toBeOnTheScreen();
  });

  it('UI-10: no limite, as não marcadas ficam desabilitadas e o texto diz por quê', async () => {
    await render(<Multi max={2} />, { wrapper: ThemeProvider });
    expect(screen.queryByText('Você escolheu o máximo de 2.')).toBeNull();
    await fireEvent.press(screen.getByRole('checkbox', { name: 'Joelho' }));
    await fireEvent.press(screen.getByRole('checkbox', { name: 'Quadril' }));
    expect(screen.getByText('Você escolheu o máximo de 2.')).toBeOnTheScreen();
    expect(screen.getByRole('checkbox', { name: 'Punho' })).toBeDisabled();
    await fireEvent.press(screen.getByRole('checkbox', { name: 'Punho' }));
    expect(screen.getByRole('checkbox', { name: 'Punho' })).not.toBeChecked();
    // Desmarcar continua possível e libera as outras.
    await fireEvent.press(screen.getByRole('checkbox', { name: 'Joelho' }));
    expect(screen.getByRole('checkbox', { name: 'Punho' })).toBeEnabled();
  });
});
