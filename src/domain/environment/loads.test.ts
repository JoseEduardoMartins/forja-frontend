import {
  buildEnvironment,
  domainCatalog,
  equipmentBySlug,
  exerciseBySlug,
  item,
  TEMPLATE_SLUGS,
  templateEnvironment,
} from '../../../tests/builders/domain';
import { availableExercises } from './availability';
import { loadSource } from './loads';

const press = exerciseBySlug('dumbbell-bench-press');
const withBench = (dumbbells: Parameters<typeof item>[1]) =>
  buildEnvironment([item('dumbbells', { quantity: 2, ...dumbbells }), item('flat-bench')]);

describe('origem da carga', () => {
  it('AMB-13: sem detalhes de carga, usa o passo padrão do equipamento e não inventa limites', () => {
    expect(loadSource(press, withBench({}), domainCatalog)).toEqual({
      equipmentId: equipmentBySlug('dumbbells').id,
      availableLoadsKg: null,
      stepKg: equipmentBySlug('dumbbells').defaultLoadStepKg,
      maxKg: null,
    });
  });

  it('AMB-13: em todo modelo de ambiente, os exercícios com carga funcionam sem detalhes e sem limite inventado', () => {
    for (const slug of TEMPLATE_SLUGS) {
      const environment = templateEnvironment(slug);
      for (const exercise of availableExercises(domainCatalog, environment)) {
        const source = loadSource(exercise, environment, domainCatalog);
        if (source) {
          expect(source.maxKg).toBeNull();
          expect(source.availableLoadsKg).toBeNull();
        }
      }
    }
  });

  it('GER-32: pesos informados vêm em ordem crescente e sem repetição; o passo do ambiente vence o padrão', () => {
    const source = loadSource(
      press,
      withBench({ availableLoadsKg: [20, 10, 16, 12, 10], loadStepKg: 1, maxLoadKg: 20 }),
      domainCatalog,
    );
    expect(source).toMatchObject({ availableLoadsKg: [10, 12, 16, 20], stepKg: 1, maxKg: 20 });
  });

  it('GER-32: exercício sem carga não tem origem de carga (decisão 46)', () => {
    expect(
      loadSource(
        exerciseBySlug('inverted-row'),
        buildEnvironment([item('low-bar')]),
        domainCatalog,
      ),
    ).toBeNull();
  });

  it('GER-32: sem combinação atendida, não há origem de carga (decisão 46)', () => {
    expect(loadSource(press, buildEnvironment([item('flat-bench')]), domainCatalog)).toBeNull();
  });

  it('GER-32: a carga vem do equipamento com carga da combinação, não do banco (decisão 46)', () => {
    expect(loadSource(press, withBench({}), domainCatalog)?.equipmentId).not.toBe(
      equipmentBySlug('flat-bench').id,
    );
  });
});
