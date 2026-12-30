import {
  buildEnvironment,
  domainCatalog,
  item,
  templateEnvironment,
} from '../../../tests/builders/domain';
import type { Environment } from '../types';
import { availableExercises } from './availability';
import { equipmentGains } from './suggest-equipment';
import { environmentSummary } from './summary';

const withItem = (environment: Environment, equipmentId: string, quantity = 2): Environment => ({
  ...environment,
  equipment: [...environment.equipment, { ...item('mat'), equipmentId, quantity }],
});
const improvisedIds = new Set(
  domainCatalog.equipment.filter((e) => e.isImprovised).map((e) => e.id),
);

describe('resumo do ambiente no cadastro', () => {
  it('AMB-14: só colchonete: exercícios disponíveis, costas e bíceps limitados e 3 sugestões', () => {
    const environment = templateEnvironment('body-and-mat');
    const summary = environmentSummary(domainCatalog, environment);
    expect(summary.availableCount).toBe(availableExercises(domainCatalog, environment).length);
    expect(summary.limited).toEqual(['back', 'biceps']);
    expect(summary.none).toEqual([]);
    expect(summary.good).toHaveLength(9);
    expect(summary.suggestedEquipmentIds).toHaveLength(3);
  });

  it('AMB-14: cada sugestão amplia as opções, e vêm da que mais amplia para a que menos amplia', () => {
    const environment = templateEnvironment('home-accessories');
    const base = environmentSummary(domainCatalog, environment);
    const counts = base.suggestedEquipmentIds.map(
      (id) =>
        environmentSummary(domainCatalog, withItem(environment, id)).availableCount -
        base.availableCount,
    );
    expect(counts.every((gain) => gain > 0)).toBe(true);
    expect([...counts].sort((a, b) => b - a)).toEqual(counts);
  });

  it('AMB-14: nenhuma sugestão é objeto improvisado nem algo que o ambiente já tem', () => {
    const environment = templateEnvironment('partial-gym');
    const owned = new Set(environment.equipment.map((e) => e.equipmentId));
    for (const gain of equipmentGains(domainCatalog, environment)) {
      expect(improvisedIds.has(gain.equipmentId)).toBe(false);
      expect(owned.has(gain.equipmentId)).toBe(false);
    }
  });

  it('AMB-14: com tudo o que libera algo, não há sugestão', () => {
    const everything = buildEnvironment(
      domainCatalog.equipment
        .filter((e) => !e.isImprovised)
        .map((e) => item(e.slug, { quantity: 2 })),
    );
    expect(environmentSummary(domainCatalog, everything).suggestedEquipmentIds).toEqual([]);
  });

  it('AMB-14: a sugestão respeita espaço e impacto do ambiente', () => {
    const small = buildEnvironment([], { space: 'small', allowsImpact: false });
    for (const gain of equipmentGains(domainCatalog, small)) {
      for (const exercise of gain.gained) {
        expect(exercise.spaceRequired).toBe('small');
        expect(exercise.impact).not.toBe('high');
      }
    }
  });
});
