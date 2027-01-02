import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';

import {
  colorTokenNames,
  colorTokens,
  type ColorTokenName,
  type Rgb,
} from '../../src/ui/theme/tokens';

const ROOT = join(__dirname, '..', '..');

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return /\.tsx$/.test(entry.name) && !/\.test\.tsx$/.test(entry.name) ? [path] : [];
  });
}

const files = [join(ROOT, 'src'), join(ROOT, 'app')].flatMap(sourceFiles);

/** Cada linha que casa com o padrão, como `arquivo:linha`. */
function matches(pattern: RegExp, allowed: (where: string, line: string) => boolean = () => false) {
  return files.flatMap((file) =>
    readFileSync(file, 'utf8')
      .split('\n')
      .map((line, i) => ({ line, where: `${relative(ROOT, file)}:${i + 1}` }))
      .filter(({ line, where }) => pattern.test(line) && !allowed(where, line))
      .map(({ where }) => where),
  );
}

describe('fonte ampliada (decisão 155)', () => {
  it('A11Y-03: nenhum texto trava o tamanho nem corta linhas', () => {
    expect(
      matches(
        /\b(allowFontScaling|maxFontSizeMultiplier|adjustsFontSizeToFit|numberOfLines|ellipsizeMode|fontSize|lineHeight)\b/,
      ),
    ).toEqual([]);
  });

  it('A11Y-03: nenhuma caixa tem altura fixa (só as barras de progresso, que não têm texto)', () => {
    const barOfProgress = (where: string) => where.startsWith('src/ui/components/StepProgress.tsx');
    expect(matches(/["'`\s](max-)?h-(\d|\[)/, barOfProgress)).toEqual([]);
  });

  it('A11Y-03: as telas só rolam pelo Screen, que sempre rola', () => {
    const screen = join('src', 'ui', 'components', 'Screen.tsx');
    expect(matches(/\b(ScrollView|SafeAreaView)\b/, (where) => where.startsWith(screen))).toEqual(
      [],
    );
    const source = readFileSync(join(ROOT, screen), 'utf8');
    expect(source).toContain('<ScrollView');
    expect(source).not.toMatch(/\bscroll\??:/);
  });
});

describe('área de toque', () => {
  // O Button e as opções de escolha têm o teste de medida (UI-04); um Pressable solto precisa da
  // mesma altura mínima de 48 dp.
  it('UI-04: todo Pressable fora dos componentes de base tem min-h-12 (48 dp)', () => {
    const missing = files
      .filter((file) => !relative(ROOT, file).startsWith(join('src', 'ui', 'components')))
      .flatMap((file) => {
        const source = readFileSync(file, 'utf8');
        // A abertura vai até o `>` sozinho na linha (formato do Prettier); `=>` não a fecha.
        return [...source.matchAll(/<Pressable\b[\s\S]*?\n\s*\/?>\n/g)]
          .filter((m) => !/className="[^"]*\bmin-h-12\b/.test(m[0]))
          .map((m) => `${relative(ROOT, file)}:${source.slice(0, m.index).split('\n').length}`);
      });
    expect(missing).toEqual([]);
  });
});

describe('contraste das cores usadas', () => {
  const luminance = (rgb: Rgb) => {
    const [r, g, b] = rgb.split(' ').map((channel) => {
      const c = Number(channel) / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    }) as [number, number, number];
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const contrast = (a: Rgb, b: Rgb) => {
    const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
    return (light + 0.05) / (dark + 0.05);
  };
  const surfaces: ColorTokenName[] = ['background', 'surface', 'surface-muted'];
  // As cores "-foreground" de cor cheia vão sobre a própria cor (primary, danger…): o UI-01 dos
  // tokens confere esses pares.
  const used = [
    ...new Set(
      files.flatMap((file) =>
        [...readFileSync(file, 'utf8').matchAll(/\btext-([a-z-]+)\b/g)].map((m) => m[1]!),
      ),
    ),
  ].filter(
    (name): name is ColorTokenName =>
      (colorTokenNames as readonly string[]).includes(name) &&
      !/^(primary|danger|success|warning)-foreground$/.test(name),
  );

  it('UI-01: toda cor de texto usada no código passa de 4,5:1 sobre os três fundos, nos dois temas', () => {
    expect(used.length).toBeGreaterThan(0);
    const low = (['light', 'dark'] as const).flatMap((scheme) =>
      used.flatMap((text) =>
        surfaces
          .map((surface) => ({
            pair: `${scheme} ${text}/${surface}`,
            ratio: contrast(colorTokens[scheme][text], colorTokens[scheme][surface]),
          }))
          .filter(({ ratio }) => ratio < 4.5)
          .map(({ pair }) => pair),
      ),
    );
    expect(low).toEqual([]);
  });
});
