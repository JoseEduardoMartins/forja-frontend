import { and, eq, isNotNull, isNull, or } from 'drizzle-orm';

import type { EnvironmentTemplate } from '@/domain/environment/templates';
import type {
  Catalog,
  Equipment,
  EquipmentRequirement,
  Exercise,
  MuscleGroup,
} from '@/domain/types';

import type { LocalDb } from '../local/catalog';
import embedded from '../local/catalog.json';
import {
  equipment,
  exerciseContraindications,
  exerciseEquipment,
  exerciseMuscles,
  exercises,
  muscleGroups,
} from '../local/schema';

export type MuscleGroupOption = { id: string; slug: string; name: string };

const byKey = <T, K>(rows: T[], key: (row: T) => K) => {
  const map = new Map<K, T[]>();
  for (const row of rows) {
    const k = key(row);
    map.set(k, [...(map.get(k) ?? []), row]);
  }
  return map;
};

/** Leituras do catálogo global no aparelho (embutido e atualizado pela sincronização). */
export function createCatalogRepository(db: LocalDb) {
  return {
    /** Grupos musculares ativos, em ordem alfabética do nome em português. */
    muscleGroups(): MuscleGroupOption[] {
      return db
        .select({ id: muscleGroups.id, slug: muscleGroups.slug, name: muscleGroups.name })
        .from(muscleGroups)
        .where(isNull(muscleGroups.deletedAt))
        .all()
        .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
    },

    /**
     * O catálogo ativo no formato do domínio, para a disponibilidade, o resumo do ambiente e o
     * gerador. Exercícios em ordem de slug, como no arquivo-fonte. Por padrão só o global: o
     * gerador não usa exercício próprio (decisão 92). Com `ownerId`, entram também os dessa conta,
     * para mostrar e adicionar ao treino. Com `includeInactive`, entram os desativados, só para
     * mostrar o nome nos treinos que já os usam (decisão 101).
     */
    domainCatalog(options: { ownerId?: string; includeInactive?: boolean } = {}): Catalog {
      const live = <T extends { deletedAt: string | null }>(rows: T[]) =>
        rows.filter((r) => r.deletedAt === null);
      const muscles = byKey(live(db.select().from(exerciseMuscles).all()), (r) => r.exerciseId);
      const requirements = byKey(
        live(db.select().from(exerciseEquipment).all()),
        (r) => r.exerciseId,
      );
      const contra = byKey(
        live(db.select().from(exerciseContraindications).all()),
        (r) => r.exerciseId,
      );
      const rows = db
        .select()
        .from(exercises)
        .where(
          and(
            options.ownerId
              ? or(isNull(exercises.ownerId), eq(exercises.ownerId, options.ownerId))
              : isNull(exercises.ownerId),
            isNull(exercises.deletedAt),
            options.includeInactive ? undefined : eq(exercises.isActive, true),
          ),
        )
        .all();
      const domainExercises: Exercise[] = rows.map((x) => {
        const groups = byKey(requirements.get(x.id) ?? [], (r) => r.optionGroup);
        return {
          id: x.id,
          slug: x.slug ?? x.id,
          name: x.name,
          instructions: x.instructions,
          movementPattern: x.movementPattern as Exercise['movementPattern'],
          difficulty: x.difficulty as Exercise['difficulty'],
          impact: x.impact as Exercise['impact'],
          isCompound: x.isCompound,
          isUnilateral: x.isUnilateral,
          tracksReps: x.tracksReps,
          tracksTime: x.tracksTime,
          tracksLoad: x.tracksLoad,
          loadMode: x.loadMode as Exercise['loadMode'],
          spaceRequired: x.spaceRequired as Exercise['spaceRequired'],
          prefersMat: x.prefersMat,
          contraindications: (contra.get(x.id) ?? []).map((c) => c.bodyArea).sort(),
          familyId: x.familyId,
          familyLevel: x.familyLevel,
          muscles: (muscles.get(x.id) ?? []).map((m) => ({
            muscleGroupId: m.muscleGroupId,
            role: m.role as 'primary' | 'secondary',
          })),
          equipmentOptions: [...groups.entries()]
            .sort(([a], [b]) => a - b)
            .map(([, items]) =>
              items.map((i): EquipmentRequirement => ({
                optionGroup: i.optionGroup,
                equipmentId: i.equipmentId,
                minQuantity: i.minQuantity,
              })),
            ),
        };
      });
      return {
        exercises: domainExercises.sort((a, b) => a.slug.localeCompare(b.slug)),
        equipment: db
          .select()
          .from(equipment)
          .where(isNull(equipment.deletedAt))
          .all()
          .map((e): Equipment => ({
            id: e.id,
            slug: e.slug,
            name: e.name,
            category: e.category as Equipment['category'],
            isImprovised: e.isImprovised,
            defaultLoadStepKg: e.defaultLoadStepKg,
          })),
        muscleGroups: db
          .select()
          .from(muscleGroups)
          .where(isNull(muscleGroups.deletedAt))
          .all()
          .map((m): MuscleGroup => ({
            id: m.id,
            slug: m.slug as MuscleGroup['slug'],
            name: m.name,
          })),
      };
    },

    /** Os exercícios próprios da conta, para a tela os distinguir do catálogo global. */
    customExerciseIds(ownerId: string): string[] {
      return db
        .select({ id: exercises.id })
        .from(exercises)
        .where(
          and(
            isNotNull(exercises.ownerId),
            eq(exercises.ownerId, ownerId),
            isNull(exercises.deletedAt),
          ),
        )
        .all()
        .map((r) => r.id)
        .sort();
    },

    /** Os cinco modelos de ambiente (continuação, 3.1). Vêm só do catálogo embutido. */
    environmentTemplates(): EnvironmentTemplate[] {
      return embedded.environmentTemplates as EnvironmentTemplate[];
    },
  };
}
