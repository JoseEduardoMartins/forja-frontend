import { colorTokenNames, colorTokens, cssVariables, toRgbString } from '@/ui/theme/tokens';
import type { ColorScheme, ColorTokenName, Rgb } from '@/ui/theme/tokens';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const tailwindConfig = require('../../tailwind.config.js');

function luminance(rgb: Rgb): number {
  const [r, g, b] = rgb.split(' ').map((channel) => {
    const c = Number(channel) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: Rgb, b: Rgb): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (light + 0.05) / (dark + 0.05);
}

const textPairs: [ColorTokenName, ColorTokenName][] = [
  ['foreground', 'background'],
  ['foreground', 'surface'],
  ['foreground', 'surface-muted'],
  ['muted-foreground', 'background'],
  ['muted-foreground', 'surface'],
  ['primary-foreground', 'primary'],
  ['danger-foreground', 'danger'],
  ['success-foreground', 'success'],
  ['warning-foreground', 'warning'],
  ['primary', 'surface'],
];

describe('tokens de cor', () => {
  it.each<ColorScheme>(['light', 'dark'])('define todos os tokens no tema %s', (scheme) => {
    expect(Object.keys(colorTokens[scheme]).sort()).toEqual([...colorTokenNames].sort());
  });

  it('mantém o tailwind.config.js em sincronia com os tokens', () => {
    expect(Object.keys(tailwindConfig.theme.extend.colors).sort()).toEqual(
      [...colorTokenNames].sort(),
    );
  });

  describe.each<ColorScheme>(['light', 'dark'])(
    'contraste no tema %s (WCAG AA, 4,5:1)',
    (scheme) => {
      it.each(textPairs)('%s sobre %s', (text, background) => {
        expect(
          contrast(colorTokens[scheme][text], colorTokens[scheme][background]),
        ).toBeGreaterThanOrEqual(4.5);
      });
    },
  );

  it('gera variáveis CSS e cores rgb()', () => {
    expect(cssVariables('light')['--color-primary']).toBe('194 65 12');
    expect(toRgbString('1 2 3')).toBe('rgb(1, 2, 3)');
  });
});
