import { fireEvent, render, screen, StyleSheet } from 'nativewind/test';
import { Text } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ThemeProvider, useTheme } from '@/ui';

import { ProfileScreen } from './ProfileScreen';

// O tema depende da configuração real do Tailwind (por exemplo, `darkMode`): o NativeWind só
// permite fixar claro ou escuro quando o CSS do projeto foi compilado com ela.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const fullTailwindConfig = require('../../../tailwind.config.js');
const { content: _content, presets: _presets, ...tailwindConfig } = fullTailwindConfig;

function CurrentScheme() {
  const { colorScheme } = useTheme();
  return <Text testID="current-scheme">{colorScheme}</Text>;
}

async function renderProfile() {
  await render(
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 390, height: 844 },
        insets: { top: 0, left: 0, right: 0, bottom: 0 },
      }}
    >
      <ThemeProvider>
        <ProfileScreen />
        <CurrentScheme />
      </ThemeProvider>
    </SafeAreaProvider>,
    { config: tailwindConfig },
  );
}

function option(name: string) {
  return screen.getByRole('button', { name });
}

describe('ProfileScreen — tema', () => {
  it('UI-06: o CSS do projeto permite fixar o tema manualmente (darkMode por classe)', async () => {
    await renderProfile();
    // O NativeWind só aceita `setColorScheme` com darkMode por classe; no modo `media` ele recusa.
    expect(StyleSheet.getFlag('darkMode')).toBe('class dark');
  });

  it('UI-06: começa seguindo o sistema', async () => {
    await renderProfile();
    expect(option('Sistema')).toBeSelected();
    expect(option('Claro')).not.toBeSelected();
    expect(option('Escuro')).not.toBeSelected();
  });

  it('UI-06: fixar o tema escuro aplica o esquema e marca a opção', async () => {
    await renderProfile();
    await fireEvent.press(option('Escuro'));
    expect(screen.getByTestId('current-scheme')).toHaveTextContent('dark');
    expect(option('Escuro')).toBeSelected();
    expect(option('Sistema')).not.toBeSelected();
  });

  it('UI-06: fixar o tema claro aplica o esquema', async () => {
    await renderProfile();
    await fireEvent.press(option('Escuro'));
    await fireEvent.press(option('Claro'));
    expect(screen.getByTestId('current-scheme')).toHaveTextContent('light');
    expect(option('Claro')).toBeSelected();
  });

  it('UI-06: a opção escolhida é indicada além da cor (marca no texto)', async () => {
    await renderProfile();
    await fireEvent.press(option('Escuro'));
    expect(screen.getByText('✓ Escuro')).toBeOnTheScreen();
    expect(screen.getByText('Claro')).toBeOnTheScreen();
  });
});
