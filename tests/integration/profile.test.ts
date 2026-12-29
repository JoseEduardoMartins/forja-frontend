import {
  createPreferencesRepository,
  createProfileRepository,
} from '../../src/data/repositories/profile';
import { pendingItems } from '../../src/data/sync/outbox';
import { buildLocalContext, USER_ID } from '../builders/local-context';

describe('perfil e preferências', () => {
  it('SIN-01: o perfil é uma linha por conta; editar mantém a data de criação e vai para a fila', () => {
    const { ctx, db } = buildLocalContext();
    const repo = createProfileRepository(ctx);
    const first = repo.save({ name: 'Ana' });
    const second = repo.save({ heightCm: 165 });
    expect(second).toMatchObject({
      userId: USER_ID,
      name: 'Ana',
      heightCm: 165,
      createdAt: first.createdAt,
    });
    expect(repo.get()).toEqual(second);
    expect(pendingItems(db).map((item) => [item.rowId, item.payload.height_cm])).toEqual([
      [JSON.stringify([USER_ID]), null],
      [JSON.stringify([USER_ID]), 165],
    ]);
  });

  it('SIN-30: questionário concluído sem os dados obrigatórios é recusado antes de gravar', () => {
    const { ctx, db } = buildLocalContext();
    const repo = createProfileRepository(ctx);
    expect(() =>
      repo.save({ name: 'Ana', onboardingCompletedAt: '2027-03-10T12:00:00.000Z' }),
    ).toThrow('questionário concluído exige');
    expect(repo.get()).toBeNull();
    expect(pendingItems(db)).toEqual([]);
    expect(() => repo.save({ heightCm: 300 })).toThrow();
  });

  it('SIN-30: preferências seguem os limites do servidor e o estilo padrão é equilibrado', () => {
    const { ctx } = buildLocalContext();
    const repo = createPreferencesRepository(ctx);
    expect(() => repo.save({ goal: 'strength', daysPerWeek: 7, sessionMinutes: 45 })).toThrow();
    expect(() => repo.save({ goal: 'strength', daysPerWeek: 3, sessionMinutes: 10 })).toThrow();
    expect(repo.save({ goal: 'strength', daysPerWeek: 3, sessionMinutes: 45 })).toMatchObject({
      trainingStyle: 'balanced',
      priorityMuscleIds: [],
    });
  });
});
