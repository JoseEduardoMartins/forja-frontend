import { createLimitationsRepository } from '../../src/data/repositories/limitations';
import { pendingItems } from '../../src/data/sync/outbox';
import { buildLocalContext } from '../builders/local-context';

describe('limitações', () => {
  it('USR-15: "nenhuma" é a lista vazia e não grava nada', () => {
    const { ctx, db } = buildLocalContext();
    const repo = createLimitationsRepository(ctx);
    expect(repo.replace([])).toEqual([]);
    expect(pendingItems(db)).toEqual([]);
  });

  it('USR-15: trocar a lista exclui a área tirada, mantém a que ficou e inclui a nova', () => {
    const { ctx, db } = buildLocalContext();
    const repo = createLimitationsRepository(ctx);
    const first = repo.replace([{ bodyArea: 'knee' }, { bodyArea: 'shoulder', notes: 'Bursite' }]);
    const knee = first.find((l) => l.bodyArea === 'knee')!;
    const after = repo.replace([{ bodyArea: 'knee' }, { bodyArea: 'lower_back' }]);
    expect(after.map((l) => l.bodyArea)).toEqual(['knee', 'lower_back']);
    expect(after.find((l) => l.bodyArea === 'knee')!.id).toBe(knee.id);
    expect(repo.areas().sort()).toEqual(['knee', 'lower_back']);
    expect(pendingItems(db).map((i) => [i.operation, i.payload.body_area ?? 'chave'])).toEqual([
      ['upsert', 'knee'],
      ['upsert', 'shoulder'],
      ['delete', 'chave'],
      ['upsert', 'lower_back'],
    ]);
  });

  it('USR-15: repetir a mesma lista não põe nada na fila; mudar só a nota atualiza', () => {
    const { ctx, db } = buildLocalContext();
    const repo = createLimitationsRepository(ctx);
    repo.replace([{ bodyArea: 'wrist', notes: 'Tendinite' }]);
    repo.replace([{ bodyArea: 'wrist', notes: ' Tendinite ' }]);
    expect(pendingItems(db)).toHaveLength(1);
    repo.replace([{ bodyArea: 'wrist', notes: 'Melhorou' }]);
    expect(pendingItems(db).map((i) => i.payload.notes)).toEqual(['Tendinite', 'Melhorou']);
  });

  it('SIN-30: área repetida, desconhecida ou nota acima de 500 caracteres é recusada', () => {
    const { ctx, db } = buildLocalContext();
    const repo = createLimitationsRepository(ctx);
    expect(() => repo.replace([{ bodyArea: 'knee' }, { bodyArea: 'knee' }])).toThrow('uma vez só');
    expect(() => repo.replace([{ bodyArea: 'tail' as never }])).toThrow();
    expect(() => repo.replace([{ bodyArea: 'hip', notes: 'x'.repeat(501) }])).toThrow();
    expect(pendingItems(db)).toEqual([]);
  });
});
