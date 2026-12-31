import * as fc from 'fast-check';

import { createEnvironmentsRepository } from '../../src/data/repositories/environments';
import { pendingItems } from '../../src/data/sync/outbox';
import { buildLocalContext, equipmentId } from '../builders/local-context';

const MAT = equipmentId('mat');
const CHAIR = equipmentId('chair'); // objeto improvisado
const CONFIRMED = '2027-03-10T11:00:00.000Z';

function setup() {
  const local = buildLocalContext();
  return { ...local, repo: createEnvironmentsRepository(local.ctx) };
}

describe('ambientes de treino', () => {
  it('AMB-08: definir B como padrão desmarca A na mesma transação, e os dois vão para a fila', () => {
    const { repo, db } = setup();
    const home = repo.create({ name: 'Casa', type: 'home', isDefault: true });
    const gym = repo.create({ name: 'Academia', type: 'gym' });
    const before = pendingItems(db).length;

    repo.setDefault(gym.id);

    expect(repo.getDefault()?.id).toBe(gym.id);
    expect(repo.get(home.id)?.isDefault).toBe(false);
    const sent = pendingItems(db).slice(before);
    expect(sent.map((item) => [item.payload.id, item.payload.is_default])).toEqual([
      [home.id, false],
      [gym.id, true],
    ]);
  });

  it('AMB-08: criar um ambiente já como padrão desmarca o anterior', () => {
    const { repo } = setup();
    const home = repo.create({ name: 'Casa', type: 'home', isDefault: true });
    const park = repo.create({ name: 'Praça', type: 'outdoor', isDefault: true });
    expect(
      repo
        .list()
        .filter((e) => e.isDefault)
        .map((e) => e.id),
    ).toEqual([park.id]);
    expect(repo.get(home.id)?.isDefault).toBe(false);
  });

  it('AMB-08: em qualquer sequência de ações, nunca há dois ambientes padrão', async () => {
    const action = fc.oneof(
      fc.record({ kind: fc.constant('create' as const), isDefault: fc.boolean() }),
      fc.record({ kind: fc.constant('setDefault' as const), pick: fc.nat() }),
      fc.record({ kind: fc.constant('remove' as const), pick: fc.nat() }),
    );
    await fc.assert(
      fc.property(fc.array(action, { maxLength: 15 }), (actions) => {
        const { repo } = setup();
        for (const a of actions) {
          const all = repo.list();
          if (a.kind === 'create')
            repo.create({ name: 'Ambiente', type: 'other', isDefault: a.isDefault });
          else if (all.length > 0 && a.kind === 'setDefault')
            repo.setDefault(all[a.pick % all.length]!.id);
          else if (all.length > 0) repo.remove(all[a.pick % all.length]!.id);
        }
        expect(repo.list().filter((e) => e.isDefault).length).toBeLessThanOrEqual(1);
      }),
      { numRuns: 100 },
    );
  });

  it('AMB-06: objeto improvisado sem confirmação de segurança é recusado e nada é gravado', () => {
    const { repo, db } = setup();
    const home = repo.create({ name: 'Casa', type: 'home' });
    const before = pendingItems(db).length;
    expect(() =>
      repo.setEquipment(home.id, [{ equipmentId: MAT }, { equipmentId: CHAIR }]),
    ).toThrow('objeto improvisado precisa de confirmação de segurança');
    expect(repo.equipmentOf(home.id)).toEqual([]);
    expect(pendingItems(db)).toHaveLength(before);

    repo.setEquipment(home.id, [{ equipmentId: CHAIR, safetyConfirmedAt: CONFIRMED }]);
    expect(repo.equipmentOf(home.id).map((e) => e.equipmentId)).toEqual([CHAIR]);
  });

  it('AMB-17: equipamento desmarcado e marcado de novo volta na mesma linha', () => {
    const { repo, db } = setup();
    const home = repo.create({ name: 'Casa', type: 'home', equipment: [{ equipmentId: MAT }] });
    repo.setEquipment(home.id, []);
    expect(repo.equipmentOf(home.id)).toEqual([]);
    repo.setEquipment(home.id, [{ equipmentId: MAT }]);

    expect(repo.equipmentOf(home.id)).toEqual([
      expect.objectContaining({ equipmentId: MAT, deletedAt: null }),
    ]);
    const rowId = JSON.stringify([home.id, MAT]);
    expect(
      pendingItems(db)
        .filter((item) => item.rowId === rowId)
        .map((item) => [item.operation, item.payload.deleted_at ?? null]),
    ).toEqual([
      ['upsert', null],
      ['delete', null],
      ['upsert', null],
    ]);
  });

  it('SIN-31: trocar a lista de equipamentos envia só o que entrou, saiu ou mudou', () => {
    const { repo, db } = setup();
    const dumbbells = equipmentId('dumbbells');
    const home = repo.create({ name: 'Casa', type: 'home', equipment: [{ equipmentId: MAT }] });
    const before = pendingItems(db).length;
    repo.setEquipment(home.id, [{ equipmentId: MAT }, { equipmentId: dumbbells, quantity: 2 }]);
    const sent = pendingItems(db).slice(before);
    expect(sent.map((item) => [item.operation, item.payload.equipment_id])).toEqual([
      ['upsert', dumbbells],
    ]);
    expect(repo.equipmentOf(home.id)).toHaveLength(2);
  });

  it('SIN-30: sem detalhes de carga, nada é inventado; pesos acima da carga máxima são recusados', () => {
    const { repo } = setup();
    const dumbbells = equipmentId('dumbbells');
    const home = repo.create({
      name: 'Casa',
      type: 'home',
      equipment: [{ equipmentId: dumbbells }],
    });
    expect(repo.equipmentOf(home.id)[0]).toMatchObject({
      quantity: 1,
      availableLoadsKg: null,
      loadStepKg: null,
      maxLoadKg: null,
    });
    expect(() =>
      repo.setEquipment(home.id, [
        { equipmentId: dumbbells, availableLoadsKg: [10, 20], maxLoadKg: 15 },
      ]),
    ).toThrow();
    expect(repo.equipmentOf(home.id)[0]?.availableLoadsKg).toBeNull();
  });

  it('SIN-33: excluir um ambiente o esconde da lista sem apagar a linha antes do servidor confirmar', () => {
    const { repo, db } = setup();
    const home = repo.create({ name: 'Casa', type: 'home' });
    repo.remove(home.id);
    expect(repo.list()).toEqual([]);
    expect(repo.get(home.id)).toBeNull();
    expect(db.query.trainingEnvironments.findFirst()).toBeDefined();
    expect(pendingItems(db).at(-1)).toMatchObject({
      operation: 'delete',
      payload: { id: home.id },
    });
  });

  it('SIN-30: nome e tipo fora das regras do servidor são recusados antes de gravar', () => {
    const { repo, db } = setup();
    expect(() => repo.create({ name: ' ', type: 'home' })).toThrow();
    expect(() => repo.create({ name: 'x'.repeat(61), type: 'home' })).toThrow();
    expect(() => repo.create({ name: 'Casa', type: 'garage' as 'home' })).toThrow();
    expect(pendingItems(db)).toEqual([]);
  });

  it('AMB-18: excluir o padrão passa o padrão para o primeiro que sobra, pelo nome (decisão 84)', () => {
    const { repo, db } = setup();
    const home = repo.create({ name: 'Casa', type: 'home', isDefault: true });
    const square = repo.create({ name: 'Praça', type: 'outdoor' });
    const condo = repo.create({ name: 'Academia do prédio', type: 'condo' });
    const before = pendingItems(db).length;
    repo.remove(home.id);
    expect(repo.getDefault()?.id).toBe(condo.id);
    expect(repo.get(square.id)?.isDefault).toBe(false);
    expect(
      pendingItems(db)
        .slice(before)
        .map((i) => [i.operation, i.payload.id]),
    ).toEqual([
      ['delete', home.id],
      ['upsert', condo.id],
    ]);
  });

  it('AMB-18: excluir um que não é o padrão não muda o padrão', () => {
    const { repo } = setup();
    const home = repo.create({ name: 'Casa', type: 'home', isDefault: true });
    const square = repo.create({ name: 'Praça', type: 'outdoor' });
    repo.remove(square.id);
    expect(repo.getDefault()?.id).toBe(home.id);
  });

  it('AMB-18: excluir o único deixa a lista vazia, sem erro', () => {
    const { repo } = setup();
    const home = repo.create({ name: 'Casa', type: 'home', isDefault: true });
    repo.remove(home.id);
    expect(repo.list()).toEqual([]);
    expect(repo.getDefault()).toBeNull();
  });

  it('SIN-01: editar dados e equipamentos grava junto, ou nada se a lista for recusada', () => {
    const { repo, db } = setup();
    const home = repo.create({ name: 'Casa', type: 'home', equipment: [{ equipmentId: MAT }] });
    const before = pendingItems(db).length;
    expect(() =>
      repo.save(home.id, { name: 'Casa nova', equipment: [{ equipmentId: CHAIR }] }),
    ).toThrow();
    expect(repo.get(home.id)?.name).toBe('Casa');
    expect(repo.equipmentOf(home.id).map((e) => e.equipmentId)).toEqual([MAT]);
    expect(pendingItems(db)).toHaveLength(before);

    repo.save(home.id, {
      name: 'Casa nova',
      space: 'small',
      equipment: [{ equipmentId: CHAIR, safetyConfirmedAt: CONFIRMED }],
    });
    expect(repo.get(home.id)).toMatchObject({ name: 'Casa nova', space: 'small' });
    expect(repo.equipmentOf(home.id).map((e) => e.equipmentId)).toEqual([CHAIR]);
  });
});
