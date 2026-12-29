const base = require('./jest.config');

/**
 * Sincronização e acesso contra o Supabase local (`npx supabase start` no forja-backend). Sem o
 * preset do Expo, que troca o `fetch` global por um simulado: aqui a rede é de verdade (só para
 * esta máquina). Um teste por vez, porque todos usam o mesmo banco. Nunca aponte para produção.
 * @type {import('jest').Config}
 */
module.exports = {
  testEnvironment: 'node',
  roots: ['<rootDir>/tests/sync'],
  transform: { '\\.[jt]sx?$': 'babel-jest' },
  transformIgnorePatterns: base.transformIgnorePatterns,
  moduleNameMapper: { '^@/(.*)$': '<rootDir>/src/$1' },
  maxWorkers: 1,
  testTimeout: 30_000,
};
