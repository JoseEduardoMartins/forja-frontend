import { availableExercises } from '../../src/domain/environment/availability';
import type { Exercise } from '../../src/domain/types';
import { TEMPLATE_SLUGS, domainCatalog, muscleId, templateEnvironment } from '../builders/domain';
import catalog from '../../src/data/local/catalog.json';
import report from './fixtures/coverage.json';

// CAT-08: o relatório de cobertura gerado no forja-backend (generated/coverage.json) confere com a
// disponibilidade calculada pelo domínio do app sobre o catálogo embutido. Se um dos lados mudar a
// regra de disponibilidade, os números deixam de bater.
const PULL = new Set(['horizontal_pull', 'vertical_pull']);
const NEEDS_PULL = new Set(['back', 'biceps']);

function domainCoverage(slug: string) {
  const available: Exercise[] = availableExercises(domainCatalog, templateEnvironment(slug));
  const muscles = catalog.muscleGroups.map(({ slug: muscle }) => {
    const id = muscleId(muscle);
    const primary = available.filter((e) =>
      e.muscles.some((m) => m.muscleGroupId === id && m.role === 'primary'),
    );
    const byDifficulty = { 1: 0, 2: 0, 3: 0 };
    for (const exercise of primary) byDifficulty[exercise.difficulty] += 1;
    const hasEssentialPattern = NEEDS_PULL.has(muscle)
      ? available.some(
          (e) => PULL.has(e.movementPattern) && e.muscles.some((m) => m.muscleGroupId === id),
        )
      : null;
    return { muscle, byDifficulty, total: primary.length, hasEssentialPattern };
  });
  return { availableExercises: available.length, muscles };
}

describe('relatório de cobertura do catálogo', () => {
  it('CAT-08: o relatório é da mesma versão do catálogo embutido e cobre todos os modelos', () => {
    expect(report.version).toBe(catalog.version);
    expect(report.templates.map((t) => t.template)).toEqual(TEMPLATE_SLUGS);
  });

  it.each(report.templates.map((t) => [t.template, t] as const))(
    'CAT-08: no modelo %s, os números do relatório são os do domínio',
    (slug, expected) => {
      const actual = domainCoverage(slug);
      expect(actual.availableExercises).toBe(expected.availableExercises);
      expect(actual.muscles).toEqual(
        expected.muscles.map((m) => ({
          muscle: m.muscle,
          byDifficulty: { 1: m.byDifficulty['1'], 2: m.byDifficulty['2'], 3: m.byDifficulty['3'] },
          total: m.total,
          hasEssentialPattern: m.hasEssentialPattern,
        })),
      );
    },
  );
});
