import {
  buildEnvironment,
  domainCatalog,
  exerciseBySlug,
  item,
  muscleId,
} from '../../../tests/builders/domain';
import { availableExercises } from '../environment/availability';
import { browseCatalog, NO_FILTERS } from './browse';

const ids = (list: { id: string }[]) => list.map((e) => e.id).sort();

describe('catálogo: busca e filtros (6.6)', () => {
  it('CAT-12: sem filtros mostra todo o catálogo, em ordem alfabética', () => {
    const shown = browseCatalog(domainCatalog, NO_FILTERS);
    expect(ids(shown)).toEqual(ids(domainCatalog.exercises));
    const names = shown.map((e) => e.name);
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b, 'pt-BR')));
  });

  it('CAT-12: a busca ignora acentos e maiúsculas', () => {
    const shown = browseCatalog(domainCatalog, { ...NO_FILTERS, query: 'FLEXAO' });
    expect(shown.map((e) => e.id)).toContain(exerciseBySlug('push-up').id);
    expect(shown.every((e) => /flex[aã]o/i.test(e.name))).toBe(true);
  });

  it('CAT-13: o filtro de músculo traz os exercícios que trabalham o músculo, principal ou secundário', () => {
    const triceps = muscleId('triceps');
    const shown = browseCatalog(domainCatalog, { ...NO_FILTERS, muscleGroupId: triceps });
    const expected = domainCatalog.exercises.filter((e) =>
      e.muscles.some((m) => m.muscleGroupId === triceps),
    );
    expect(ids(shown)).toEqual(ids(expected));
    expect(
      expected.some((e) =>
        e.muscles.some((m) => m.muscleGroupId === triceps && m.role === 'secondary'),
      ),
    ).toBe(true);
  });

  it('CAT-13: o filtro de padrão traz só aquele padrão de movimento', () => {
    const shown = browseCatalog(domainCatalog, { ...NO_FILTERS, pattern: 'vertical_pull' });
    expect(shown.length).toBeGreaterThan(0);
    expect(shown.every((e) => e.movementPattern === 'vertical_pull')).toBe(true);
    expect(ids(shown)).toEqual(
      ids(domainCatalog.exercises.filter((e) => e.movementPattern === 'vertical_pull')),
    );
  });

  it('CAT-14: "disponível neste ambiente" traz só o que é possível no ambiente escolhido', () => {
    const environment = buildEnvironment([item('mat')]);
    const shown = browseCatalog(domainCatalog, { ...NO_FILTERS, environment });
    expect(ids(shown)).toEqual(ids(availableExercises(domainCatalog, environment)));
    expect(shown.map((e) => e.id)).not.toContain(exerciseBySlug('barbell-back-squat').id);
  });

  it.each(['', 'ponte', 'elevação', 'x'])(
    'CAT-13, CAT-14: busca "%s", músculo, padrão e ambiente valem juntos',
    (query) => {
      const environment = buildEnvironment([item('mat')]);
      const glutes = muscleId('glutes');
      const shown = browseCatalog(domainCatalog, {
        query,
        muscleGroupId: glutes,
        pattern: 'hinge',
        environment,
      });
      const possible = new Set(ids(availableExercises(domainCatalog, environment)));
      const plain = (t: string) => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
      const expected = domainCatalog.exercises.filter(
        (e) =>
          possible.has(e.id) &&
          e.movementPattern === 'hinge' &&
          e.muscles.some((m) => m.muscleGroupId === glutes) &&
          plain(e.name).includes(plain(query)),
      );
      expect(ids(shown)).toEqual(ids(expected));
      if (query === '') expect(shown.length).toBeGreaterThan(0);
    },
  );
});
