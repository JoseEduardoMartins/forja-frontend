// Roda as jornadas ponta a ponta do Maestro em .maestro/ (decisão 156: no GitHub Actions).
//   node scripts/run-e2e.mjs          todas as jornadas
//   node scripts/run-e2e.mjs --main   só as marcadas com a tag main (jornada 1)
// Cada execução usa e-mails novos: E2E_RUN_ID, ou um valor gerado aqui. Sem o Maestro, falha.
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';

const dir = '.maestro';
const flows = existsSync(dir) ? readdirSync(dir).filter((f) => /^\d.*\.ya?ml$/.test(f)) : [];
if (flows.length === 0) {
  console.error('Nenhuma jornada em .maestro/.');
  process.exit(1);
}

const version = spawnSync('maestro', ['--version'], { encoding: 'utf8' });
if (version.error || version.status !== 0) {
  console.error(
    'Maestro não encontrado. Instale: https://docs.maestro.dev/getting-started/installing-maestro',
  );
  process.exit(1);
}

const runId = process.env.E2E_RUN_ID ?? Date.now().toString(36);
console.warn(`E2E_RUN_ID=${runId}`);
const args = [
  'test',
  dir,
  '-e',
  `RUN_ID=${runId}`,
  '--format',
  'junit',
  '--output',
  'reports/e2e.xml',
];
if (process.argv.includes('--main')) args.push('--include-tags', 'main');

const run = spawnSync('maestro', args, { stdio: 'inherit' });
process.exit(run.status ?? 1);
