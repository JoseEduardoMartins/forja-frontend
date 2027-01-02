import { createCatalogRepository } from '../../src/data/repositories/catalog';
import { domainCatalog } from '../builders/domain';
import { buildLocalContext } from '../builders/local-context';

const bySlug = <T extends { slug: string }>(items: T[]) =>
  [...items].sort((a, b) => a.slug.localeCompare(b.slug));
const normalized = (x: (typeof domainCatalog.exercises)[number]) => ({
  ...x,
  contraindications: [...x.contraindications].sort(),
  muscles: [...x.muscles].sort((a, b) => a.muscleGroupId.localeCompare(b.muscleGroupId)),
  equipmentOptions: x.equipmentOptions.map((g) =>
    [...g].sort((a, b) => a.equipmentId.localeCompare(b.equipmentId)),
  ),
});

describe('catálogo lido do aparelho', () => {
  it('CAT-11, ARQ-05: depois do catálogo embutido, o domínio recebe o mesmo catálogo do arquivo-fonte', () => {
    const { db } = buildLocalContext();
    const loaded = createCatalogRepository(db).domainCatalog();
    expect(bySlug(loaded.exercises).map(normalized)).toEqual(
      bySlug(domainCatalog.exercises).map(normalized),
    );
    expect(bySlug(loaded.equipment)).toEqual(bySlug(domainCatalog.equipment));
    expect(bySlug(loaded.muscleGroups)).toEqual(bySlug(domainCatalog.muscleGroups));
  });

  it('CAT-11: os cinco modelos de ambiente, na ordem do arquivo-fonte', () => {
    const { db } = buildLocalContext();
    expect(
      createCatalogRepository(db)
        .environmentTemplates()
        .map((t) => t.name),
    ).toEqual([
      'Só o corpo',
      'Corpo e colchonete',
      'Casa com alguns acessórios',
      'Academia parcial',
      'Academia completa',
    ]);
  });
});
