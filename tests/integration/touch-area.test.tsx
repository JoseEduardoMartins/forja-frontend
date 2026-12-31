import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { render, screen } from 'nativewind/test';

import { Button } from '@/ui/components/Button';
import type { ButtonVariant } from '@/ui/components/Button';
import { MultiChoice, SingleChoice } from '@/ui/components/Choice';
import { ThemeProvider } from '@/ui/theme/ThemeProvider';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const tailwindConfig = require('../../tailwind.config.js');

/**
 * O NativeWind só gera estilos para as classes que encontra. Para medir o botão real, liberamos
 * todas as classes escritas no código do componente: se ele deixar de usar a área mínima, o teste falha.
 */
const buttonSource = readFileSync(join(__dirname, '../../src/ui/components/Button.tsx'), 'utf8');
const classesInSource = [...buttonSource.matchAll(/'([^']*)'/g)].flatMap((match) =>
  (match[1] ?? '').split(/\s+/).filter(Boolean),
);

const variants: ButtonVariant[] = ['primary', 'secondary', 'ghost', 'danger'];

describe('Button — área de toque', () => {
  it.each(variants)('UI-04: variante %s tem pelo menos 48 × 48 dp', async (variant) => {
    await render(<Button label="Começar" variant={variant} />, {
      config: { theme: tailwindConfig.theme, safelist: classesInSource },
    });
    const style = screen.getByRole('button', { name: 'Começar' }).props.style;
    expect(style.minHeight).toBeGreaterThanOrEqual(48);
    expect(style.minWidth).toBeGreaterThanOrEqual(48);
  });

  it('UI-04: mantém a área mínima desabilitado e carregando', async () => {
    await render(<Button label="Salvar" disabled loading />, {
      config: { theme: tailwindConfig.theme, safelist: classesInSource },
    });
    const style = screen.getByRole('button', { name: 'Salvar' }).props.style;
    expect(style.minHeight).toBeGreaterThanOrEqual(48);
    expect(style.minWidth).toBeGreaterThanOrEqual(48);
  });
});

const choiceSource = readFileSync(join(__dirname, '../../src/ui/components/Choice.tsx'), 'utf8');
const choiceClasses = [...choiceSource.matchAll(/'([^']*)'/g)].flatMap((match) =>
  (match[1] ?? '').split(/\s+/).filter(Boolean),
);
const options = [
  { value: 'a', label: 'Opção A' },
  { value: 'b', label: 'Opção B' },
] as const;

describe('opções de escolha — área de toque', () => {
  it.each([
    ['marcada', 'a'],
    ['desmarcada', null],
  ] as const)(
    'UI-04: opção de escolha única %s tem pelo menos 48 dp de altura',
    async (_, value) => {
      await render(
        <ThemeProvider>
          <SingleChoice label="Grupo" options={options} value={value} onChange={() => {}} />
        </ThemeProvider>,
        { config: { theme: tailwindConfig.theme, safelist: choiceClasses } },
      );
      for (const option of screen.getAllByRole('radio')) {
        expect(option.props.style.minHeight).toBeGreaterThanOrEqual(48);
      }
    },
  );

  it('UI-04: opção de escolha múltipla, inclusive desabilitada no limite, tem 48 dp', async () => {
    await render(
      <ThemeProvider>
        <MultiChoice label="Grupo" options={options} values={['a']} max={1} onChange={() => {}} />
      </ThemeProvider>,
      { config: { theme: tailwindConfig.theme, safelist: choiceClasses } },
    );
    expect(screen.getByRole('checkbox', { name: 'Opção B' })).toBeDisabled();
    for (const option of screen.getAllByRole('checkbox')) {
      expect(option.props.style.minHeight).toBeGreaterThanOrEqual(48);
    }
  });
});
