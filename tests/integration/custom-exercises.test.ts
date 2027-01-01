import { exercises } from '../../src/data/local/schema';
import { createCatalogRepository } from '../../src/data/repositories/catalog';
import {
  createCustomExercisesRepository,
  CustomExerciseError,
} from '../../src/data/repositories/custom-exercises';
import { createPlansRepository } from '../../src/data/repositories/plans';
import { pendingItems } from '../../src/data/sync/outbox';
import type { CustomExerciseDraft } from '../../src/domain/catalog/custom';
import { buildPrescription, exerciseBySlug, muscleId } from '../builders/domain';
import { buildLocalContext, equipmentId, USER_ID } from '../builders/local-context';

const OTHER = '0b0b0b0b-0000-4000-8000-00000000000b';

const draft = (overrides: Partial<CustomExerciseDraft> = {}): CustomExerciseDraft => ({
  name: 'Elevação de quadril no sofá',
  instructions: 'Costas no sofá, pés no chão.',
  movementPattern: 'hinge',
  difficulty: 1,
  impact: 'low',
  tracksReps: true,
  tracksTime: false,
  tracksLoad: true,
  loadMode: 'added',
  muscles: [
    { muscleGroupId: muscleId('glutes'), role: 'primary' },
    { muscleGroupId: muscleId('hamstrings'), role: 'secondary' },
  ],
  equipmentIds: [equipmentId('chair')],
  contraindications: ['knee'],
  ...overrides,
});

function setup() {
  const built = buildLocalContext();
  const repo = createCustomExercisesRepository(built.ctx);
  const mine = () =>
    createCatalogRepository(built.db).domainCatalog({ ownerId: USER_ID }).exercises;
  return { ...built, repo, mine };
}

describe('exercícios próprios (decisão 92)', () => {
  it('CAT-15: criar grava o exercício, os músculos, a combinação de equipamentos e as áreas numa gravação', () => {
    const { repo, mine, db, writes, ctx } = setup();
    const id = repo.create(draft());
    const saved = mine().find((e) => e.id === id)!;
    expect(saved).toMatchObject({
      name: 'Elevação de quadril no sofá',
      instructions: 'Costas no sofá, pés no chão.',
      movementPattern: 'hinge',
      difficulty: 1,
      impact: 'low',
      tracksReps: true,
      tracksTime: false,
      tracksLoad: true,
      loadMode: 'added',
      contraindications: ['knee'],
      familyId: null,
      equipmentOptions: [[{ optionGroup: 1, equipmentId: equipmentId('chair'), minQuantity: 1 }]],
    });
    expect(saved.muscles).toEqual(draft().muscles);
    expect(writes.count).toBe(1);
    expect(pendingItems(db).map((i) => [i.tableName, i.operation])).toEqual([
      ['exercises', 'upsert'],
      ['exercise_muscles', 'upsert'],
      ['exercise_muscles', 'upsert'],
      ['exercise_equipment', 'upsert'],
      ['exercise_contraindications', 'upsert'],
    ]);
    // O dono não vai no envio: o servidor usa auth.uid() (SEG-05).
    expect(pendingItems(db)[0]!.payload).not.toHaveProperty('owner_id');
    expect(
      createCatalogRepository(db)
        .domainCatalog()
        .exercises.map((e) => e.id),
    ).not.toContain(id);
    expect(ctx.userId).toBe(USER_ID);
  });

  it('CAT-15: sem equipamento, o exercício é de corpo e chão e fica possível em qualquer ambiente', () => {
    const { repo, mine } = setup();
    const id = repo.create(draft({ equipmentIds: [] }));
    expect(mine().find((e) => e.id === id)!.equipmentOptions).toEqual([]);
  });

  it.each<[string, Partial<CustomExerciseDraft>]>([
    [
      'sem músculo principal',
      { muscles: [{ muscleGroupId: muscleId('glutes'), role: 'secondary' }] },
    ],
    ['músculo fora do catálogo', { muscles: [{ muscleGroupId: OTHER, role: 'primary' }] }],
    ['equipamento fora do catálogo', { equipmentIds: [OTHER] }],
    ['sem repetições nem tempo', { tracksReps: false, tracksTime: false }],
    ['nome vazio', { name: ' ' }],
    ['dificuldade 4', { difficulty: 4 as 1 }],
  ])('CAT-16: recusa %s sem gravar nada', (_, overrides) => {
    const { repo, db } = setup();
    expect(() => repo.create(draft(overrides))).toThrow(CustomExerciseError);
    expect(pendingItems(db)).toHaveLength(0);
    expect(
      db
        .select()
        .from(exercises)
        .all()
        .filter((e) => e.ownerId),
    ).toHaveLength(0);
  });

  it('CAT-17: editar troca os campos e as ligações; o que saiu vai como exclusão', () => {
    const { repo, mine, db } = setup();
    const id = repo.create(draft());
    const before = pendingItems(db).length;
    repo.update(
      id,
      draft({
        name: 'Ponte no sofá',
        muscles: [{ muscleGroupId: muscleId('glutes'), role: 'primary' }],
        equipmentIds: [],
        contraindications: ['knee', 'lower_back'],
      }),
    );
    const saved = mine().find((e) => e.id === id)!;
    expect(saved.name).toBe('Ponte no sofá');
    expect(saved.muscles).toEqual([{ muscleGroupId: muscleId('glutes'), role: 'primary' }]);
    expect(saved.equipmentOptions).toEqual([]);
    expect(saved.contraindications).toEqual(['knee', 'lower_back']);
    expect(
      pendingItems(db)
        .slice(before)
        .map((i) => [i.tableName, i.operation]),
    ).toEqual([
      ['exercises', 'upsert'],
      ['exercise_muscles', 'delete'],
      ['exercise_equipment', 'delete'],
      ['exercise_contraindications', 'upsert'],
    ]);
  });

  it('CAT-17: marcar de novo um músculo tirado reativa a mesma ligação (decisão 20)', () => {
    const { repo, mine, db } = setup();
    const id = repo.create(draft());
    repo.update(id, draft({ muscles: [{ muscleGroupId: muscleId('glutes'), role: 'primary' }] }));
    repo.update(id, draft());
    expect(mine().find((e) => e.id === id)!.muscles).toEqual(draft().muscles);
    expect(pendingItems(db).at(-1)).toMatchObject({
      tableName: 'exercise_muscles',
      operation: 'upsert',
      payload: { muscle_group_id: muscleId('hamstrings'), deleted_at: null },
    });
  });

  it('SEG-05 (aparelho): não edita nem exclui exercício global ou de outra conta', () => {
    const { repo, db, ctx } = setup();
    const theirs = createCustomExercisesRepository({ ...ctx, userId: OTHER }).create(draft());
    const before = pendingItems(db).length;
    expect(() => repo.update(theirs, draft())).toThrow(CustomExerciseError);
    expect(() => repo.remove(theirs)).toThrow(CustomExerciseError);
    expect(() => repo.update(exerciseBySlug('push-up').id, draft())).toThrow(CustomExerciseError);
    expect(repo.get(theirs)).toBeNull();
    expect(repo.get(exerciseBySlug('push-up').id)).toBeNull();
    expect(pendingItems(db)).toHaveLength(before);
  });

  it('CAT-18: excluir desativa: sai do catálogo, mas continua no treino com o nome (decisão 101)', () => {
    const { repo, mine, db, ctx } = setup();
    const id = repo.create(draft());
    const plans = createPlansRepository(ctx);
    const day = plans.createManual({ days: 1, environmentId: null }).workouts[0]!;
    plans.addExercise(day.id, id, buildPrescription());
    repo.remove(id);
    expect(mine().map((e) => e.id)).not.toContain(id);
    expect(repo.get(id)).toBeNull();
    const withInactive = createCatalogRepository(db).domainCatalog({
      ownerId: USER_ID,
      includeInactive: true,
    });
    expect(withInactive.exercises.find((e) => e.id === id)?.name).toBe(
      'Elevação de quadril no sofá',
    );
    expect(plans.active()!.workouts[0]!.exercises.map((e) => e.exerciseId)).toEqual([id]);
    expect(pendingItems(db).at(-1)).toMatchObject({
      tableName: 'exercises',
      operation: 'upsert',
      payload: { id, is_active: false },
    });
  });
});
