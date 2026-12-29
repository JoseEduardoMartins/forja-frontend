import { DarkTheme, DefaultTheme, ThemeProvider as NavigationThemeProvider } from 'expo-router';
import type { Theme } from 'expo-router';
import { useColorScheme, vars } from 'nativewind';
import { createContext, useCallback, useContext, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { View } from 'react-native';

import { colorTokens, cssVariables, toRgbString } from './tokens';
import type { ColorScheme } from './tokens';

export type ThemePreference = ColorScheme | 'system';

type ThemeContextValue = {
  colorScheme: ColorScheme;
  preference: ThemePreference;
  setPreference: (preference: ThemePreference) => void;
};

const ThemeContext = createContext<ThemeContextValue | null>(null);

const schemeVars: Record<ColorScheme, ReturnType<typeof vars>> = {
  light: vars(cssVariables('light')),
  dark: vars(cssVariables('dark')),
};

function navigationTheme(scheme: ColorScheme): Theme {
  const base = scheme === 'dark' ? DarkTheme : DefaultTheme;
  const tokens = colorTokens[scheme];
  return {
    ...base,
    colors: {
      ...base.colors,
      primary: toRgbString(tokens.primary),
      background: toRgbString(tokens.background),
      card: toRgbString(tokens.surface),
      text: toRgbString(tokens.foreground),
      border: toRgbString(tokens.border),
      notification: toRgbString(tokens.danger),
    },
  };
}

/**
 * Aplica os tokens de cor (variáveis CSS) e o tema da navegação.
 * Segue o sistema por padrão; `setPreference` permite fixar claro ou escuro.
 */
export function ThemeProvider({ children }: { children: ReactNode }) {
  const { colorScheme: current, setColorScheme } = useColorScheme();
  const colorScheme: ColorScheme = current ?? 'light';
  const [preference, setPreferenceState] = useState<ThemePreference>('system');

  const setPreference = useCallback(
    (next: ThemePreference) => {
      setPreferenceState(next);
      setColorScheme(next);
    },
    [setColorScheme],
  );

  const value = useMemo<ThemeContextValue>(
    () => ({ colorScheme, preference, setPreference }),
    [colorScheme, preference, setPreference],
  );

  return (
    <ThemeContext.Provider value={value}>
      <NavigationThemeProvider value={navigationTheme(colorScheme)}>
        <View style={[{ flex: 1 }, schemeVars[colorScheme]]}>{children}</View>
      </NavigationThemeProvider>
    </ThemeContext.Provider>
  );
}

export function useTheme(): ThemeContextValue {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error('useTheme precisa estar dentro de <ThemeProvider>.');
  }
  return context;
}
