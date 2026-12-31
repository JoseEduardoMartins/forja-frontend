import {
  domainCatalog,
  environmentTemplates,
  equipmentBySlug,
  templateEnvironment,
} from '../../../tests/builders/domain';
import { environmentFromTemplate, type EnvironmentTemplate } from './templates';

const improvisedIds = new Set(
  domainCatalog.equipment.filter((e) => e.isImprovised).map((e) => e.id),
);

describe('modelos de ambiente', () => {
  it('AMB-12: nenhum modelo do catálogo traz objeto improvisado', () => {
    for (const template of environmentTemplates) {
      expect(template.equipment.filter((e) => improvisedIds.has(e.equipmentId))).toEqual([]);
    }
  });

  it('AMB-12: mesmo que um modelo trouxesse objeto improvisado, ele não entra no ambiente', () => {
    const template: EnvironmentTemplate = {
      slug: 'teste',
      name: 'Teste',
      description: 'Modelo de teste.',
      type: 'home',
      needsReview: false,
      equipment: [
        { equipmentId: equipmentBySlug('chair').id, quantity: 1 },
        { equipmentId: equipmentBySlug('mat').id, quantity: 1 },
      ],
    };
    expect(
      environmentFromTemplate(template, domainCatalog).equipment.map((e) => e.equipmentId),
    ).toEqual([equipmentBySlug('mat').id]);
  });

  it('AMB-11: o modelo só preenche a lista; corrigir o ambiente não muda o modelo', () => {
    const template = environmentTemplates.find((t) => t.slug === 'home-accessories')!;
    const before = JSON.stringify(template);
    const environment = environmentFromTemplate(template, domainCatalog);
    environment.equipment.pop();
    environment.equipment[0]!.quantity = 9;
    expect(JSON.stringify(template)).toBe(before);
    expect(templateEnvironment('home-accessories').equipment).toHaveLength(
      template.equipment.length,
    );
  });

  it('AMB-11: os cinco pontos de partida da continuação existem, do só corpo à academia completa', () => {
    expect(environmentTemplates.map((t) => t.name)).toEqual([
      'Só o corpo',
      'Corpo e colchonete',
      'Casa com alguns acessórios',
      'Academia parcial',
      'Academia completa',
    ]);
    expect(environmentTemplates.find((t) => t.slug === 'partial-gym')!.needsReview).toBe(true);
  });

  it('AMB-13: o modelo não traz detalhes de carga nem confirmação de segurança', () => {
    for (const template of environmentTemplates) {
      for (const e of environmentFromTemplate(template, domainCatalog).equipment) {
        expect(e).toMatchObject({
          availableLoadsKg: null,
          loadStepKg: null,
          maxLoadKg: null,
          safetyConfirmed: false,
        });
      }
    }
  });
});
