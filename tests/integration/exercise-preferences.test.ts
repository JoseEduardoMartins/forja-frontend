import { exerciseMuscles, exercises } from '../../src/data/local/schema';
import { createCatalogRepository } from '../../src/data/repositories/catalog';
import { createExercisePreferencesRepository } from '../../src/data/repositories/exercise-preferences';
import { pendingItems } from '../../src/data/sync/outbox';
import { exerciseBySlug, muscleId } from '../builders/domain';
import { buildLocalContext, USER_ID } from '../builders/local-context';

const PUSH_UP = exerciseBySlug('push-up').id;
const SQUAT = exerciseBySlug('bodyweight-squat').id;
const OTHER = '0b0b0b0b-0000-4000-8000-00000000000b';

/** Um exercício próprio gravado direto no banco (a tela de criar chega na parte 6d). */
function insertOwnExercise(
  db: ReturnType<typeof buildLocalContext>['db'],
  ownerId: string,
  id: string,
) {
  const at = '2027-03-10T12:00:00.000Z';
  db.insert(exercises)
    .values({
      id,
      ownerId,
      slug: null,
      name: 'Remada na porta',
      instructions: '',
      movementPattern: 'horizontal_pull',
      difficulty: 1,
      impact: 'low',
      tracksReps: true,
      tracksTime: false,
      tracksLoad: false,
      createdAt: at,
      updatedAt: at,
    })
    .run();
  db.insert(exerciseMuscles)
    .values({
      exerciseId: id,
      muscleGroupId: muscleId('back'),
      role: 'primary',
      createdAt: at,
      updatedAt: at,
    })
    .run();
}

describe('favoritos e bloqueios', () => {
  it('TRN-09: marcar, trocar e tirar a marca; cada mudança vai para a fila', () => {
    const { ctx, db } = buildLocalContext();
    const repo = createExercisePreferencesRepository(ctx);
    repo.set(PUSH_UP, 'favorite');
    repo.set(SQUAT, 'blocked');
    expect(repo.favoriteIds()).toEqual([PUSH_UP]);
    expect(repo.blockedIds()).toEqual([SQUAT]);
    repo.set(PUSH_UP, 'blocked');
    expect(repo.of(PUSH_UP)).toBe('blocked');
    expect(repo.favoriteIds()).toEqual([]);
    repo.set(PUSH_UP, null);
    expect(repo.of(PUSH_UP)).toBeNull();
    expect(pendingItems(db).map((i) => [i.operation, i.payload.preference ?? null])).toEqual([
      ['upsert', 'favorite'],
      ['upsert', 'blocked'],
      ['upsert', 'blocked'],
      ['delete', null],
    ]);
  });

  it('AMB-17: marcar de novo depois de tirar reativa a mesma linha (decisão 20)', () => {
    const { ctx, db } = buildLocalContext();
    const repo = createExercisePreferencesRepository(ctx);
    repo.set(PUSH_UP, 'favorite');
    repo.set(PUSH_UP, null);
    repo.set(PUSH_UP, 'favorite');
    expect(repo.favoriteIds()).toEqual([PUSH_UP]);
    expect(pendingItems(db).at(-1)).toMatchObject({
      operation: 'upsert',
      payload: { exercise_id: PUSH_UP, preference: 'favorite', deleted_at: null },
    });
  });

  it('TRN-09: repetir a mesma marca não põe nada na fila', () => {
    const { ctx, db } = buildLocalContext();
    const repo = createExercisePreferencesRepository(ctx);
    repo.set(PUSH_UP, 'favorite');
    const before = pendingItems(db).length;
    repo.set(PUSH_UP, 'favorite');
    repo.set(SQUAT, null);
    expect(pendingItems(db)).toHaveLength(before);
  });

  it('SEG-05 (aparelho): não marca exercício próprio de outra conta nem um que não existe', () => {
    const { ctx, db } = buildLocalContext();
    insertOwnExercise(db, OTHER, '0e0e0e0e-0000-4000-8000-000000000001');
    const repo = createExercisePreferencesRepository(ctx);
    expect(() => repo.set('0e0e0e0e-0000-4000-8000-000000000001', 'favorite')).toThrow();
    expect(() => repo.set('0e0e0e0e-0000-4000-8000-000000000099', 'favorite')).toThrow();
    expect(pendingItems(db)).toHaveLength(0);
  });
});

describe('exercícios próprios no catálogo do aparelho', () => {
  it('TRN-10: o gerador recebe só o catálogo global; a tela também vê os próprios desta conta (decisão 92)', () => {
    const { db } = buildLocalContext();
    const mine = '0e0e0e0e-0000-4000-8000-000000000001';
    const theirs = '0e0e0e0e-0000-4000-8000-000000000002';
    insertOwnExercise(db, USER_ID, mine);
    insertOwnExercise(db, OTHER, theirs);
    const catalog = createCatalogRepository(db);
    const global = catalog.domainCatalog().exercises.map((e) => e.id);
    const shown = catalog.domainCatalog({ ownerId: USER_ID }).exercises.map((e) => e.id);
    expect(global).not.toContain(mine);
    expect(shown).toContain(mine);
    expect(shown).not.toContain(theirs);
    expect(shown).toHaveLength(global.length + 1);
    expect(catalog.customExerciseIds(USER_ID)).toEqual([mine]);
    const own = catalog.domainCatalog({ ownerId: USER_ID }).exercises.find((e) => e.id === mine)!;
    expect(own).toMatchObject({ name: 'Remada na porta', equipmentOptions: [] });
    expect(own.muscles).toEqual([{ muscleGroupId: muscleId('back'), role: 'primary' }]);
  });
});
