/**
 * Testes que o Stryker roda contra cada mutante de `src/domain` (MUT-01): os do domínio e os
 * contratos que conferem as regras dele.
 * @type {import('jest').Config}
 */
const base = require('./jest.config');

module.exports = {
  ...base,
  // O domínio não usa React Native: ambiente Node com o mixin que informa a cobertura ao Stryker.
  testEnvironment: '@stryker-mutator/jest-runner/jest-env/node',
  setupFiles: [],
  setupFilesAfterEnv: [],
  testMatch: [
    '<rootDir>/src/domain/**/*.test.ts',
    '<rootDir>/tests/contract/generator-config.contract.test.ts',
  ],
};
