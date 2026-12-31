const { defineConfig, globalIgnores } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');
const prettierConfig = require('eslint-config-prettier/flat');

/**
 * Camadas (seção 4 do documento de produto):
 *   app → features → domain / data / ui
 * - domain: TypeScript puro; não importa nenhuma outra camada, nem React, rede, banco ou relógio.
 * - data: pode usar domain.
 * - ui: componentes e tokens; não conhece features, data nem rotas.
 * - features: usa domain, data e ui; nunca importa rotas.
 * - app: rotas; usa features (e ui/data só para provedores e layouts).
 */
const layerZones = [
  {
    target: './src/domain',
    from: ['./app', './src/features', './src/data', './src/ui'],
    message: 'src/domain é TypeScript puro e não importa outras camadas.',
  },
  {
    target: './src/data',
    from: ['./app', './src/features', './src/ui'],
    message: 'src/data só pode importar src/domain.',
  },
  {
    target: './src/ui',
    from: ['./app', './src/features', './src/data'],
    message: 'src/ui não conhece features, dados nem rotas.',
  },
  {
    target: './src/features',
    from: ['./app'],
    message: 'features não importam rotas (app/).',
  },
];

module.exports = defineConfig([
  globalIgnores([
    'dist/*',
    'coverage/*',
    '.stryker-tmp/**',
    'reports/**',
    '.expo/*',
    'expo-env.d.ts',
    'src/data/local/migrations/**',
  ]),
  expoConfig,
  prettierConfig,
  {
    rules: {
      'import/no-restricted-paths': ['error', { zones: layerZones }],
      'no-console': ['warn', { allow: ['warn', 'error'] }],
    },
  },
  {
    files: ['src/domain/**/*.{ts,tsx}'],
    ignores: ['src/domain/**/*.test.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: [
                'react',
                'react-*',
                'react-native',
                'react-native-*',
                'expo',
                'expo-*',
                '@expo/*',
                '@supabase/*',
                '@tanstack/*',
                'drizzle-orm',
                'drizzle-orm/*',
                'zustand',
                'zustand/*',
              ],
              message: 'src/domain não depende de React, Expo, rede ou banco.',
            },
          ],
        },
      ],
      'no-restricted-properties': [
        'error',
        {
          object: 'Math',
          property: 'random',
          message: 'Receba a aleatoriedade (semente) como parâmetro.',
        },
        { object: 'Date', property: 'now', message: 'Receba a data como parâmetro.' },
      ],
      'no-restricted-syntax': [
        'error',
        {
          selector: "NewExpression[callee.name='Date'][arguments.length=0]",
          message: 'Receba a data como parâmetro em vez de usar o relógio global.',
        },
      ],
    },
  },
  {
    files: ['**/*.test.{ts,tsx}', 'tests/**/*', 'jest/**', 'scripts/**'],
    languageOptions: {
      globals: {
        jest: 'readonly',
        describe: 'readonly',
        it: 'readonly',
        expect: 'readonly',
        beforeEach: 'readonly',
        afterEach: 'readonly',
        beforeAll: 'readonly',
        afterAll: 'readonly',
      },
    },
  },
  {
    // Scripts de linha de comando escrevem no terminal.
    files: ['scripts/**'],
    rules: { 'no-console': 'off' },
  },
]);
