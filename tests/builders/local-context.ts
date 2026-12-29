import { applyEmbeddedCatalog } from '../../src/data/local/catalog';
import type { LocalContext } from '../../src/data/local/context';
import catalog from '../../src/data/local/catalog.json';
import { createLocalDb } from '../support/local-db';

export const USER_ID = '0a0a0a0a-0000-4000-8000-00000000000a';

/** Equipamentos do catálogo embutido, pelo slug. */
export const equipmentId = (slug: string) => {
  const found = catalog.equipment.find((e) => e.slug === slug);
  if (!found) throw new Error(`equipamento desconhecido: ${slug}`);
  return found.id;
};

/**
 * Banco SQLite real em memória, com o catálogo embutido, relógio que anda 1 s a cada leitura e
 * ids sequenciais no formato UUID v4. Nada de data real nem aleatório.
 */
export function buildLocalContext(overrides: Partial<LocalContext> = {}) {
  const { db, sqlite } = createLocalDb();
  applyEmbeddedCatalog(db);
  let tick = 0;
  let seq = 0;
  const writes = { count: 0 };
  const ctx: LocalContext = {
    db,
    userId: USER_ID,
    now: () => new Date(Date.UTC(2027, 2, 10, 12, 0, tick++)).toISOString(),
    newId: () => `00000000-0000-4000-8000-${(++seq).toString(16).padStart(12, '0')}`,
    onWrite: () => {
      writes.count += 1;
    },
    ...overrides,
  };
  return { ctx, db, sqlite, writes };
}
