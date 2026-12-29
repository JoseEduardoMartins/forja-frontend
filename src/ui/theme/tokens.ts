/**
 * Tokens de cor do tema. Valores em triplas RGB ("r g b") para que o Tailwind
 * aplique opacidade com `<alpha-value>`. Cada chave vira a variável CSS
 * `--color-<chave>` e a classe `bg-<chave>`, `text-<chave>`, `border-<chave>`.
 *
 * Os pares de texto/fundo são verificados por contraste nos testes (WCAG AA).
 */
export const colorTokenNames = [
  'background',
  'surface',
  'surface-muted',
  'border',
  'foreground',
  'muted-foreground',
  'primary',
  'primary-foreground',
  'danger',
  'danger-foreground',
  'success',
  'success-foreground',
  'warning',
  'warning-foreground',
] as const;

export type ColorTokenName = (typeof colorTokenNames)[number];
export type ColorScheme = 'light' | 'dark';
export type Rgb = `${number} ${number} ${number}`;

export const colorTokens: Record<ColorScheme, Record<ColorTokenName, Rgb>> = {
  light: {
    background: '250 250 249',
    surface: '255 255 255',
    'surface-muted': '245 245 244',
    border: '214 211 209',
    foreground: '28 25 23',
    'muted-foreground': '87 83 78',
    primary: '194 65 12',
    'primary-foreground': '255 255 255',
    danger: '185 28 28',
    'danger-foreground': '255 255 255',
    success: '21 128 61',
    'success-foreground': '255 255 255',
    warning: '146 64 14',
    'warning-foreground': '255 255 255',
  },
  dark: {
    background: '12 10 9',
    surface: '28 25 23',
    'surface-muted': '41 37 36',
    border: '68 64 60',
    foreground: '250 250 249',
    'muted-foreground': '168 162 158',
    primary: '251 146 60',
    'primary-foreground': '28 25 23',
    danger: '248 113 113',
    'danger-foreground': '28 25 23',
    success: '74 222 128',
    'success-foreground': '28 25 23',
    warning: '251 191 36',
    'warning-foreground': '28 25 23',
  },
};

/** Converte uma tripla RGB em `rgb(r, g, b)`, para APIs que não leem classes (navegação, barra de status). */
export function toRgbString(value: Rgb): string {
  return `rgb(${value.split(' ').join(', ')})`;
}

/** Variáveis CSS de um esquema, no formato aceito por `vars()` do NativeWind. */
export function cssVariables(scheme: ColorScheme): Record<`--color-${ColorTokenName}`, Rgb> {
  const entries = colorTokenNames.map((name) => [`--color-${name}`, colorTokens[scheme][name]]);
  return Object.fromEntries(entries) as Record<`--color-${ColorTokenName}`, Rgb>;
}

/** Área mínima de toque, em dp (acessibilidade). */
export const minTouchSize = 48;
