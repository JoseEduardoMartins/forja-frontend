import { and, eq, isNull } from 'drizzle-orm';
import { z } from 'zod';

import { CUSTOM_EXERCISE_LIMITS, type CustomExerciseDraft } from '@/domain/catalog/custom';
import { LOAD_MODES } from '@/domain/controls/schema';
import { BODY_AREAS } from '@/domain/profile/preferences';
import type { Exercise } from '@/domain/types';

import { write, type LocalContext, type Tx } from '../local/context';
import {
  equipment,
  exerciseContraindications,
  exerciseEquipment,
  exerciseMuscles,
  exercises,
  muscleGroups,
} from '../local/schema';
import { deleteRow, upsertRow } from '../sync/outbox';
import { createCatalogRepository } from './catalog';

const PATTERNS = [
  'squat',
  'hinge',
  'lunge',
  'horizontal_push',
  'vertical_push',
  'horizontal_pull',
  'vertical_pull',
  'isolation',
  'core',
  'cardio',
  'mobility',
] as const;

/**
 * As mesmas regras do Postgres em `exercises` e nas ligações, checadas antes de gravar: um item
 * que o servidor recusaria ficaria bloqueado na fila. Pelo menos um músculo principal (decisão 92).
 */
const draftSchema = z
  .object({
    name: z.string().trim().min(1).max(CUSTOM_EXERCISE_LIMITS.name),
    instructions: z.string().trim().max(CUSTOM_EXERCISE_LIMITS.instructions),
    movementPattern: z.enum(PATTERNS),
    difficulty: z.union([z.literal(1), z.literal(2), z.literal(3)]),
    impact: z.enum(['low', 'medium', 'high']),
    tracksReps: z.boolean(),
    tracksTime: z.boolean(),
    tracksLoad: z.boolean(),
    loadMode: z.enum(LOAD_MODES),
    muscles: z
      .array(z.object({ muscleGroupId: z.uuid(), role: z.enum(['primary', 'secondary']) }))
      .refine((list) => list.some((m) => m.role === 'primary'), 'sem músculo principal')
      .refine(
        (list) => new Set(list.map((m) => m.muscleGroupId)).size === list.length,
        'músculo repetido',
      ),
    equipmentIds: z.array(z.uuid()).max(10),
    contraindications: z.array(z.enum(BODY_AREAS)),
  })
  .refine((d) => d.tracksReps || d.tracksTime, 'repetições ou tempo');

export class CustomExerciseError extends Error {
  constructor(
    readonly code: 'invalid' | 'not_found',
    message: string,
  ) {
    super(message);
    this.name = 'CustomExerciseError';
  }
}

type Link = { createdAt: string; deletedAt: string | null };

/**
 * Exercícios próprios da conta (decisões 92 e 101): criar, editar, ler e excluir. Excluir
 * desativa: o exercício sai do catálogo e da lista de adicionar, mas os treinos e o histórico que
 * já o usam continuam com ele.
 */
export function createCustomExercisesRepository(ctx: LocalContext) {
  const ownRow = (db: Pick<Tx, 'select'>, id: string) =>
    db
      .select()
      .from(exercises)
      .where(
        and(eq(exercises.id, id), eq(exercises.ownerId, ctx.userId), isNull(exercises.deletedAt)),
      )
      .get();

  function validate(tx: Tx, input: CustomExerciseDraft) {
    const parsed = draftSchema.safeParse(input);
    if (!parsed.success) throw new CustomExerciseError('invalid', parsed.error.message);
    const draft = parsed.data;
    const knownMuscles = new Set(
      tx
        .select({ id: muscleGroups.id })
        .from(muscleGroups)
        .where(isNull(muscleGroups.deletedAt))
        .all()
        .map((m) => m.id),
    );
    const knownEquipment = new Set(
      tx
        .select({ id: equipment.id })
        .from(equipment)
        .where(isNull(equipment.deletedAt))
        .all()
        .map((e) => e.id),
    );
    if (draft.muscles.some((m) => !knownMuscles.has(m.muscleGroupId))) {
      throw new CustomExerciseError('invalid', 'músculo fora do catálogo');
    }
    if (draft.equipmentIds.some((id) => !knownEquipment.has(id))) {
      throw new CustomExerciseError('invalid', 'equipamento fora do catálogo');
    }
    return { ...draft, equipmentIds: [...new Set(draft.equipmentIds)] };
  }

  /** Grava as ligações: o que mudou ou voltou vai como upsert, o que saiu como exclusão. */
  function syncLinks<T extends Link>(
    tx: Tx,
    name: 'exercise_muscles' | 'exercise_equipment' | 'exercise_contraindications',
    current: T[],
    wanted: Omit<T, 'createdAt' | 'updatedAt' | 'deletedAt'>[],
    key: (row: Omit<T, 'createdAt' | 'updatedAt' | 'deletedAt'>) => string,
    same: (a: T, b: Omit<T, 'createdAt' | 'updatedAt' | 'deletedAt'>) => boolean,
    now: string,
  ) {
    const existing = new Map(current.map((row) => [key(row), row]));
    const keep = new Set<string>();
    for (const row of wanted) {
      const k = key(row);
      keep.add(k);
      const old = existing.get(k);
      if (old && old.deletedAt === null && same(old, row)) continue;
      upsertRow(tx, ctx, name, {
        ...row,
        createdAt: old?.createdAt ?? now,
        updatedAt: now,
        deletedAt: null,
      });
    }
    for (const [k, row] of existing) {
      if (!keep.has(k) && row.deletedAt === null) deleteRow(tx, ctx, name, row);
    }
  }

  function save(tx: Tx, id: string, draft: ReturnType<typeof validate>, createdAt: string | null) {
    const now = ctx.now();
    upsertRow(tx, ctx, 'exercises', {
      id,
      ownerId: ctx.userId,
      slug: null,
      name: draft.name,
      instructions: draft.instructions,
      movementPattern: draft.movementPattern,
      difficulty: draft.difficulty,
      impact: draft.impact,
      isCompound: false,
      isUnilateral: false,
      tracksReps: draft.tracksReps,
      tracksTime: draft.tracksTime,
      tracksLoad: draft.tracksLoad,
      loadMode: draft.loadMode,
      spaceRequired: 'small',
      prefersMat: false,
      familyId: null,
      familyLevel: null,
      isActive: true,
      createdAt: createdAt ?? now,
      updatedAt: now,
      deletedAt: null,
    });
    syncLinks(
      tx,
      'exercise_muscles',
      tx.select().from(exerciseMuscles).where(eq(exerciseMuscles.exerciseId, id)).all(),
      draft.muscles.map((m) => ({ exerciseId: id, muscleGroupId: m.muscleGroupId, role: m.role })),
      (r) => r.muscleGroupId,
      (a, b) => a.role === b.role,
      now,
    );
    syncLinks(
      tx,
      'exercise_equipment',
      tx.select().from(exerciseEquipment).where(eq(exerciseEquipment.exerciseId, id)).all(),
      draft.equipmentIds.map((equipmentId) => ({
        exerciseId: id,
        optionGroup: 1,
        equipmentId,
        minQuantity: 1,
      })),
      (r) => `${r.optionGroup}:${r.equipmentId}`,
      (a, b) => a.minQuantity === b.minQuantity,
      now,
    );
    syncLinks(
      tx,
      'exercise_contraindications',
      tx
        .select()
        .from(exerciseContraindications)
        .where(eq(exerciseContraindications.exerciseId, id))
        .all(),
      draft.contraindications.map((bodyArea) => ({ exerciseId: id, bodyArea })),
      (r) => r.bodyArea,
      () => true,
      now,
    );
  }

  return {
    /** Um exercício próprio ativo desta conta, no formato do domínio; `null` se não for dela. */
    get(id: string): Exercise | null {
      const row = ownRow(ctx.db, id);
      if (!row?.isActive) return null;
      return (
        createCatalogRepository(ctx.db)
          .domainCatalog({ ownerId: ctx.userId })
          .exercises.find((e) => e.id === id) ?? null
      );
    },

    create(input: CustomExerciseDraft): string {
      return write(ctx, (tx) => {
        const draft = validate(tx, input);
        const id = ctx.newId();
        save(tx, id, draft, null);
        return id;
      });
    },

    update(id: string, input: CustomExerciseDraft): void {
      write(ctx, (tx) => {
        const row = ownRow(tx, id);
        if (!row?.isActive) throw new CustomExerciseError('not_found', 'exercício não encontrado');
        save(tx, id, validate(tx, input), row.createdAt);
      });
    },

    /** Excluir desativa (decisão 101). */
    remove(id: string): void {
      write(ctx, (tx) => {
        const row = ownRow(tx, id);
        if (!row?.isActive) throw new CustomExerciseError('not_found', 'exercício não encontrado');
        upsertRow(tx, ctx, 'exercises', { ...row, isActive: false, updatedAt: ctx.now() });
      });
    },
  };
}
