/**
 * @jest-environment node
 */
import { createHash } from 'node:crypto';

import catalog from '../../src/data/local/catalog.json';
import { contentHash } from '../support/content-hash';

// Mesmo namespace e mesma regra do forja-backend (catalog/ids.ts): UUID v5 de `${tipo}:${slug}`.
const FORJA_NAMESPACE = '6f1b6c1e-6d2a-4c7e-9a43-3d8f2b7c5e10';

function uuidV5(name: string, namespace: string): string {
  const ns = Buffer.from(namespace.replace(/-/g, ''), 'hex');
  const bytes = createHash('sha1').update(ns).update(name, 'utf8').digest().subarray(0, 16);
  bytes[6] = (bytes[6]! & 0x0f) | 0x50;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = bytes.toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

describe('catálogo embutido igual ao do servidor', () => {
  it('CAT-06: a cópia embutida confere com a versão e o hash gravados pelo backend', () => {
    expect(contentHash(catalog)).toBe(catalog.hash);
    expect(catalog.version).toBeGreaterThanOrEqual(1);
  });

  it('CAT-06: o gerador de UUID v5 bate com o vetor da RFC', () => {
    // Vetor publicado (python.org no namespace DNS).
    expect(uuidV5('python.org', '6ba7b810-9dad-11d1-80b4-00c04fd430c8')).toBe(
      '886313e1-3b8a-5372-9b90-0c9aee199e5d',
    );
  });

  it('CAT-06: todo ID do catálogo embutido é o UUID v5 do slug, como no servidor', () => {
    const wrong = [
      ...catalog.muscleGroups.map((m) => ['muscle_group', m.slug, m.id] as const),
      ...catalog.equipment.map((e) => ['equipment', e.slug, e.id] as const),
      ...catalog.families.map((f) => ['exercise_family', f.slug, f.id] as const),
      ...catalog.exercises.map((x) => ['exercise', x.slug, x.id] as const),
    ].filter(([kind, slug, id]) => uuidV5(`${kind}:${slug}`, FORJA_NAMESPACE) !== id);
    expect(wrong).toEqual([]);
  });

  it('CAT-06: as referências do catálogo apontam para IDs do próprio catálogo', () => {
    const ids = new Set([
      ...catalog.muscleGroups.map((m) => m.id),
      ...catalog.equipment.map((e) => e.id),
      ...catalog.families.map((f) => f.id),
    ]);
    const refs = catalog.exercises.flatMap((x) => [
      ...x.muscles.map((m) => m.muscleGroupId),
      ...x.equipmentOptions.flat().map((o) => o.equipmentId),
      ...(x.familyId ? [x.familyId] : []),
    ]);
    expect(refs.filter((id) => !ids.has(id))).toEqual([]);
  });
});
