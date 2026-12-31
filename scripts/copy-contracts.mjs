// Copia os contratos gerados no forja-backend para o app, ou confere a cópia (--check).
// Uso: node scripts/copy-contracts.mjs [--check] [caminho do forja-backend]
// Sem caminho, usa FORJA_BACKEND_DIR ou ../forja-backend.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const check = args.includes('--check');
const backend = resolve(
  args.find((a) => !a.startsWith('--')) ??
    process.env.FORJA_BACKEND_DIR ??
    join(root, '..', 'forja-backend'),
);

/** Origem no backend → destino no app. */
export const CONTRACTS = {
  'generated/catalog.json': 'src/data/local/catalog.json',
  'generated/sync-tables.json': 'src/data/sync/sync-tables.json',
  'generated/controls-cases.json': 'tests/contract/fixtures/controls-cases.json',
  'generated/coverage.json': 'tests/contract/fixtures/coverage.json',
};

if (!existsSync(join(backend, 'generated'))) {
  console.error(
    `forja-backend não encontrado em ${backend}. Passe o caminho ou defina FORJA_BACKEND_DIR.`,
  );
  process.exit(2);
}

let stale = 0;
for (const [from, to] of Object.entries(CONTRACTS)) {
  const source = readFileSync(join(backend, from), 'utf8');
  const target = join(root, to);
  const current = existsSync(target) ? readFileSync(target, 'utf8') : null;
  if (current === source) continue;
  if (check) {
    console.error(`desatualizado: ${to} (compare com ${from} do forja-backend)`);
    stale += 1;
  } else {
    writeFileSync(target, source);
    console.log(`copiado: ${from} → ${to}`);
  }
}
if (check && stale > 0) process.exit(1);
if (check) console.log('contratos iguais aos do forja-backend');
