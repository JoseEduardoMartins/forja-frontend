/**
 * Testes de mutação do domínio (MUT-01). Meta de 80%, por enquanto só como alerta: o resultado não
 * quebra o CI. Roda na rodada noturna (`npm run test:mutation`).
 * @type {import('@stryker-mutator/api/core').PartialStrykerOptions}
 */
export default {
  testRunner: 'jest',
  jest: {
    projectType: 'custom',
    configFile: 'jest.stryker.config.js',
    enableFindRelatedTests: false,
  },
  mutate: ['src/domain/**/*.ts', '!src/domain/**/*.test.ts', '!src/domain/**/types.ts'],
  checkers: ['typescript'],
  tsconfigFile: 'tsconfig.json',
  coverageAnalysis: 'perTest',
  // Os testes de propriedades são lentos: com o tempo padrão, mutantes que eles pegariam estouravam
  // o tempo e contavam como detectados, escondendo sobreviventes. 30 s por mutante evita isso.
  timeoutMS: 30_000,
  // Guarda o resultado por mutante: a próxima rodada local só refaz o que mudou. No CI começa do zero.
  incremental: true,
  incrementalFile: 'reports/stryker-incremental.json',
  thresholds: { high: 90, low: 80, break: null },
  reporters: ['clear-text', 'progress', 'html', 'json'],
  htmlReporter: { fileName: 'reports/mutation/index.html' },
  jsonReporter: { fileName: 'reports/mutation/mutation.json' },
  tempDirName: '.stryker-tmp',
  ignorePatterns: ['/.agents', '/.claude', '/android', '/ios', '/.expo', '/reports', '/coverage'],
};
