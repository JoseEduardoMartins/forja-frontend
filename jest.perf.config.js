// Medição de desempenho (PERF-01), fora da suíte normal: roda com `npm run test:perf`.
const base = require('./jest.config');

module.exports = {
  ...base,
  testMatch: ['<rootDir>/tests/performance/**/*.perf.ts'],
};
