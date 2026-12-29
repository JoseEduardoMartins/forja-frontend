// Roda as jornadas ponta a ponta do Maestro em .maestro/.
// Sem jornadas, avisa e sai sem erro; com jornadas e sem o Maestro instalado, falha.
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';

const dir = '.maestro';
const flows = existsSync(dir) ? readdirSync(dir).filter((f) => /\.ya?ml$/.test(f)) : [];

if (flows.length === 0) {
  console.log('Nenhuma jornada em .maestro/ ainda. As jornadas E2E-01 a E2E-05 entram na Fase 9.');
  process.exit(0);
}

const version = spawnSync('maestro', ['--version'], { encoding: 'utf8' });
if (version.error || version.status !== 0) {
  console.error(
    'Maestro não encontrado. Instale: https://docs.maestro.dev/getting-started/installing-maestro',
  );
  process.exit(1);
}

const run = spawnSync('maestro', ['test', dir], { stdio: 'inherit' });
process.exit(run.status ?? 1);
