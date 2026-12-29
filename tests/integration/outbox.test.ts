import { syncOutbox, trainingEnvironments } from '../../src/data/local/schema';
import { createEnvironmentsRepository } from '../../src/data/repositories/environments';
import { createProfileRepository } from '../../src/data/repositories/profile';
import { outboxCount, pendingItems, removeConfirmed } from '../../src/data/sync/outbox';
import { syncSpec } from '../../src/data/sync/tables';
import { buildLocalContext, equipmentId } from '../builders/local-context';

describe('fila de envio', () => {
  it('SIN-01: a gravação e o item da fila entram juntos', () => {
    const { ctx, db } = buildLocalContext();
    const env = createEnvironmentsRepository(ctx).create({
      name: 'Casa',
      type: 'home',
      equipment: [{ equipmentId: equipmentId('mat') }],
    });
    expect(db.select().from(trainingEnvironments).all()).toHaveLength(1);
    expect(pendingItems(db).map((item) => [item.tableName, item.rowId, item.operation])).toEqual([
      ['training_environments', JSON.stringify([env.id]), 'upsert'],
      ['environment_equipment', JSON.stringify([env.id, equipmentId('mat')]), 'upsert'],
    ]);
  });

  it('SIN-01: se uma parte falha, nem o dado nem a fila ficam gravados', () => {
    const { ctx, db, writes } = buildLocalContext();
    const repo = createEnvironmentsRepository(ctx);
    expect(() =>
      repo.create({
        name: 'Casa',
        type: 'home',
        equipment: [
          { equipmentId: equipmentId('mat') },
          { equipmentId: '11111111-1111-4111-8111-111111111111' },
        ],
      }),
    ).toThrow('equipamento fora do catálogo');
    expect(db.select().from(trainingEnvironments).all()).toEqual([]);
    expect(db.select().from(syncOutbox).all()).toEqual([]);
    expect(writes.count).toBe(0);
  });

  it('SIN-01: a fila é avisada só depois do commit', () => {
    const { ctx, db } = buildLocalContext();
    let seenAtNotice = -1;
    ctx.onWrite = () => {
      seenAtNotice = outboxCount(db);
    };
    createProfileRepository(ctx).save({ name: 'Ana' });
    expect(seenAtNotice).toBe(1);
  });

  it('SIN-32: cada item tem um mutation_id próprio e a fila mantém a ordem de gravação', () => {
    const { ctx, db } = buildLocalContext();
    const profile = createProfileRepository(ctx);
    profile.save({ name: 'Ana' });
    profile.save({ name: 'Ana Maria' });
    const items = pendingItems(db);
    expect(new Set(items.map((item) => item.mutationId)).size).toBe(2);
    expect(items.map((item) => item.payload.name)).toEqual(['Ana', 'Ana Maria']);
  });

  it('SEG-02: o envio leva só as colunas permitidas, sem dono nem updated_at', () => {
    const { ctx, db } = buildLocalContext();
    const env = createEnvironmentsRepository(ctx);
    const home = env.create({
      name: 'Casa',
      type: 'home',
      equipment: [{ equipmentId: equipmentId('mat') }],
    });
    env.remove(home.id);
    for (const item of pendingItems(db)) {
      const spec = syncSpec(item.tableName);
      const keys = Object.keys(item.payload).sort();
      if (item.operation === 'upsert') {
        expect(keys).toEqual([...spec.pushColumns].sort());
      } else {
        expect(keys).toEqual(spec.key.filter((k) => k !== spec.owner).sort());
      }
      expect(keys).not.toContain('user_id');
      expect(keys).not.toContain('updated_at');
    }
    expect(pendingItems(db).at(-1)).toMatchObject({
      operation: 'delete',
      payload: { id: home.id },
    });
  });

  it('SIN-32: só sai da fila o que o servidor confirmou', () => {
    const { ctx, db } = buildLocalContext();
    const profile = createProfileRepository(ctx);
    profile.save({ name: 'Ana' });
    profile.save({ name: 'Ana Maria' });
    const [first] = pendingItems(db);
    removeConfirmed(db, [first!.mutationId]);
    expect(pendingItems(db).map((item) => item.payload.name)).toEqual(['Ana Maria']);
  });
});
