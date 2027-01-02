/**
 * Testes do dia a dia: sem rede e sem Supabase. Os de `tests/sync/` falam com o Supabase local e têm
 * configuração própria (`jest.sync.config.js`, `npm run test:sync`).
 * @type {import('jest').Config}
 */
module.exports = {
  preset: 'jest-expo',
  setupFilesAfterEnv: ['<rootDir>/jest/setup.ts'],
  // As telas montam o app inteiro (Expo Router). Sozinho, o teste mais lento leva 1,5 s; com todos os
  // arquivos em paralelo, o primeiro teste de um arquivo passou de 5 s (o padrão do Jest) no CI e
  // aqui. O limite é de travamento, não de desempenho: desempenho é `npm run test:perf`.
  testTimeout: 30_000,
  testPathIgnorePatterns: ['/node_modules/', '/.expo/', '<rootDir>/tests/sync/'],
  // Cópias temporárias do Stryker (testes de mutação).
  modulePathIgnorePatterns: ['<rootDir>/.stryker-tmp/', '<rootDir>/reports/'],
  transformIgnorePatterns: [
    'node_modules/(?!((jest-)?react-native|@react-native(-community)?)|expo(nent)?|@expo(nent)?/.*|@expo-google-fonts/.*|react-navigation|@react-navigation/.*|standard-navigation|nativewind|react-native-css-interop|fast-check|pure-rand)',
  ],
  moduleNameMapper: {
    '\\.css$': '<rootDir>/jest/style-mock.js',
  },
  collectCoverageFrom: [
    'src/**/*.{ts,tsx}',
    '!src/**/*.test.{ts,tsx}',
    '!src/**/index.ts',
    '!**/*.d.ts',
  ],
  // COV-01: o domínio com pelo menos 90% de linhas e ramos, somado (vale com --coverage, como no CI).
  coverageThreshold: {
    './src/domain/': { lines: 90, branches: 90 },
  },
};
