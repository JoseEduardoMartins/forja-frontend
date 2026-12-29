/** @type {import('tailwindcss').Config} */

// Mantenha esta lista igual a `colorTokenNames` em src/ui/theme/tokens.ts (há um teste que confere).
const colorTokenNames = [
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
];

const colors = Object.fromEntries(
  colorTokenNames.map((name) => [name, `rgb(var(--color-${name}) / <alpha-value>)`]),
);

module.exports = {
  content: ['./app/**/*.{js,jsx,ts,tsx}', './src/**/*.{js,jsx,ts,tsx}'],
  presets: [require('nativewind/preset')],
  // Por classe, e não por `media`: o Perfil permite fixar claro ou escuro, e o NativeWind só aceita a
  // troca manual nesse modo. As cores vêm das variáveis do tema, então não usamos classes `dark:`.
  darkMode: 'class',
  theme: {
    extend: {
      colors,
      minHeight: { touch: '48px' },
      minWidth: { touch: '48px' },
    },
  },
  plugins: [],
};
