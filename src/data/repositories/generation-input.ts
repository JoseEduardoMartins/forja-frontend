import { and, eq, inArray, isNotNull, isNull } from 'drizzle-orm';

import type {
  DayEnvironment,
  GeneratorInput,
  LockedExercise,
  RecordedLoad,
} from '@/domain/generator/types';
import { ageOn } from '@/domain/profile/age';
import type { Environment } from '@/domain/types';

import type { LocalContext } from '../local/context';
import { exercises, sessionExercises, sessionSets, workoutSessions } from '../local/schema';
import { createBodyMeasurementsRepository } from './body-measurements';
import { createEnvironmentsRepository, type TrainingEnvironment } from './environments';
import { createExercisePreferencesRepository } from './exercise-preferences';
import { createHealthScreeningsRepository } from './health-screenings';
import { createLimitationsRepository } from './limitations';
import { createPlansRepository, rowPrescription } from './plans';
import { createPreferencesRepository, createProfileRepository } from './profile';

export type GenerationInputResult =
  | { ok: true; input: GeneratorInput }
  | { ok: false; reason: 'profile_incomplete' | 'no_environment' };

/** Um ambiente gravado no formato do domínio. */
export function environmentOf(ctx: LocalContext, env: TrainingEnvironment): DayEnvironment {
  const items = createEnvironmentsRepository(ctx).equipmentOf(env.id);
  const environment: Environment = {
    space: env.space as Environment['space'],
    allowsImpact: env.allowsImpact,
    equipment: items.map((i) => ({
      equipmentId: i.equipmentId,
      quantity: i.quantity,
      availableLoadsKg: i.availableLoadsKg ?? null,
      loadStepKg: i.loadStepKg,
      maxLoadKg: i.maxLoadKg,
      safetyConfirmed: i.safetyConfirmedAt !== null,
    })),
  };
  return { id: env.id, environment };
}

/**
 * A última carga de cada exercício em cada ambiente, das sessões concluídas (séries de
 * aquecimento não contam). Máquinas só valem no mesmo ambiente; quem decide é o domínio.
 */
function recordedLoads(ctx: LocalContext): RecordedLoad[] {
  const rows = ctx.db
    .select({
      exerciseId: sessionExercises.exerciseId,
      environmentId: workoutSessions.environmentId,
      loadKg: sessionSets.loadKg,
      recordedAt: sessionSets.completedAt,
    })
    .from(sessionSets)
    .innerJoin(sessionExercises, eq(sessionExercises.id, sessionSets.sessionExerciseId))
    .innerJoin(workoutSessions, eq(workoutSessions.id, sessionExercises.sessionId))
    .where(
      and(
        eq(sessionSets.userId, ctx.userId),
        eq(workoutSessions.status, 'completed'),
        isNull(workoutSessions.deletedAt),
        isNull(sessionExercises.deletedAt),
        isNull(sessionSets.deletedAt),
        eq(sessionSets.isWarmup, false),
        isNotNull(sessionSets.loadKg),
        isNotNull(sessionSets.completedAt),
      ),
    )
    .all();
  const latest = new Map<string, RecordedLoad>();
  for (const r of rows) {
    const key = `${r.exerciseId}|${r.environmentId ?? ''}`;
    const current = latest.get(key);
    if (!current || r.recordedAt! > current.recordedAt) {
      latest.set(key, {
        exerciseId: r.exerciseId,
        environmentId: r.environmentId,
        loadKg: r.loadKg!,
        recordedAt: r.recordedAt!,
      });
    }
  }
  return [...latest.values()].sort((a, b) =>
    `${a.exerciseId}${a.environmentId}`.localeCompare(`${b.exerciseId}${b.environmentId}`),
  );
}

/**
 * Monta a entrada do gerador com o que está no aparelho: perfil, preferências, peso atual,
 * triagem, limitações, favoritos e bloqueios, o plano ativo (exercícios usados e travados), o
 * ambiente de cada dia e as cargas registradas. Dia sem ambiente usa o padrão (decisão 96).
 */
export function buildGenerationInput(ctx: LocalContext, today: string): GenerationInputResult {
  const profile = createProfileRepository(ctx).get();
  const preferences = createPreferencesRepository(ctx).get();
  if (!profile?.birthDate || !profile.experienceLevel || !preferences) {
    return { ok: false, reason: 'profile_incomplete' };
  }

  const environments = createEnvironmentsRepository(ctx);
  const all = environments.list();
  const fallback = environments.getDefault() ?? all[0];
  if (!fallback) return { ok: false, reason: 'no_environment' };

  const active = createPlansRepository(ctx).active();
  const workouts = active?.workouts ?? [];
  const byId = new Map(all.map((e) => [e.id, e]));
  const dayEnvironments = Array.from({ length: preferences.daysPerWeek }, (_, i) => {
    const chosen = workouts[i]?.environmentId;
    return environmentOf(ctx, (chosen && byId.get(chosen)) || fallback);
  });

  const planRows = workouts.flatMap((w) => w.exercises);
  const ids = [...new Set(planRows.map((r) => r.exerciseId))].sort();
  const unilateral = new Map(
    ids.length === 0
      ? []
      : ctx.db
          .select({ id: exercises.id, isUnilateral: exercises.isUnilateral })
          .from(exercises)
          .where(inArray(exercises.id, ids))
          .all()
          .map((e) => [e.id, e.isUnilateral] as const),
  );
  const locked: LockedExercise[] = workouts.flatMap((w) =>
    w.exercises
      .filter((e) => e.isLocked)
      .map((e) => ({
        dayIndex: w.position,
        exerciseId: e.exerciseId,
        prescription: rowPrescription(e, unilateral.get(e.exerciseId) ?? false),
      })),
  );

  const preferencesRepo = createExercisePreferencesRepository(ctx);
  return {
    ok: true,
    input: {
      goal: preferences.goal as GeneratorInput['goal'],
      level: profile.experienceLevel as GeneratorInput['level'],
      daysPerWeek: preferences.daysPerWeek as GeneratorInput['daysPerWeek'],
      sessionMinutes: preferences.sessionMinutes,
      trainingStyle: preferences.trainingStyle as GeneratorInput['trainingStyle'],
      priorityMuscleIds: preferences.priorityMuscleIds,
      limitations: createLimitationsRepository(ctx).areas(),
      age: ageOn(profile.birthDate, today),
      weightKg: createBodyMeasurementsRepository(ctx).current()?.weightKg ?? null,
      heightCm: profile.heightCm,
      screening: createHealthScreeningsRepository(ctx).status(),
      favoriteExerciseIds: preferencesRepo.favoriteIds(),
      blockedExerciseIds: preferencesRepo.blockedIds(),
      previousPlanExerciseIds: ids,
      dayEnvironments,
      recordedLoads: recordedLoads(ctx),
      locked,
    },
  };
}
