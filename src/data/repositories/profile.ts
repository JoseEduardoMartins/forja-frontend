import { and, eq, isNull } from 'drizzle-orm';
import { z } from 'zod';

import { write, type LocalContext } from '../local/context';
import { profiles, trainingPreferences } from '../local/schema';
import { upsertRow } from '../sync/outbox';

export type Profile = typeof profiles.$inferSelect;
export type ProfileInput = Partial<
  Pick<
    Profile,
    'name' | 'birthDate' | 'heightCm' | 'sex' | 'experienceLevel' | 'onboardingCompletedAt'
  >
>;

export type TrainingPreferences = typeof trainingPreferences.$inferSelect;
export type TrainingPreferencesInput = Pick<
  TrainingPreferences,
  'goal' | 'daysPerWeek' | 'sessionMinutes'
> &
  Partial<Pick<TrainingPreferences, 'trainingStyle' | 'priorityMuscleIds'>>;

/** As mesmas regras do Postgres, checadas antes de gravar (um item recusado ficaria bloqueado). */
const profileRow = z
  .object({
    name: z.string().trim().min(1).max(100).nullable(),
    birthDate: z.iso.date().nullable(),
    heightCm: z.number().min(50).max(260).nullable(),
    sex: z.enum(['female', 'male', 'other']).nullable(),
    experienceLevel: z.enum(['beginner', 'intermediate', 'advanced']).nullable(),
    onboardingCompletedAt: z.iso.datetime({ offset: true }).nullable(),
  })
  .refine(
    (p) =>
      p.onboardingCompletedAt === null ||
      (p.name !== null &&
        p.birthDate !== null &&
        p.heightCm !== null &&
        p.experienceLevel !== null),
    { message: 'questionário concluído exige nome, nascimento, altura e nível' },
  );

const preferencesRow = z.object({
  goal: z.enum(['strength', 'hypertrophy', 'endurance', 'weight_loss', 'general_health']),
  daysPerWeek: z.number().int().min(1).max(6),
  sessionMinutes: z.number().int().min(20).max(120),
  trainingStyle: z.enum(['balanced', 'weights', 'calisthenics']),
  priorityMuscleIds: z.array(z.uuid()).max(11),
});

/** Perfil do usuário: uma linha por conta, criada no primeiro `save`. */
export function createProfileRepository(ctx: LocalContext) {
  const find = (db: Pick<LocalContext['db'], 'select'>) =>
    db
      .select()
      .from(profiles)
      .where(and(eq(profiles.userId, ctx.userId), isNull(profiles.deletedAt)))
      .get() ?? null;

  return {
    get: (): Profile | null => find(ctx.db),

    save(input: ProfileInput): Profile {
      return write(ctx, (tx) => {
        const existing = find(tx);
        const now = ctx.now();
        const row: Profile = {
          name: null,
          birthDate: null,
          heightCm: null,
          sex: null,
          experienceLevel: null,
          onboardingCompletedAt: null,
          ...existing,
          ...input,
          userId: ctx.userId,
          createdAt: existing?.createdAt ?? now,
          updatedAt: now,
          deletedAt: null,
        };
        profileRow.parse(row);
        upsertRow(tx, ctx, 'profiles', row);
        return row;
      });
    },
  };
}

/** Preferências de treino: uma linha por conta. */
export function createPreferencesRepository(ctx: LocalContext) {
  const find = (db: Pick<LocalContext['db'], 'select'>) =>
    db
      .select()
      .from(trainingPreferences)
      .where(and(eq(trainingPreferences.userId, ctx.userId), isNull(trainingPreferences.deletedAt)))
      .get() ?? null;

  return {
    get: (): TrainingPreferences | null => find(ctx.db),

    save(input: TrainingPreferencesInput): TrainingPreferences {
      return write(ctx, (tx) => {
        const existing = find(tx);
        const now = ctx.now();
        const row: TrainingPreferences = {
          trainingStyle: 'balanced',
          priorityMuscleIds: [],
          ...existing,
          ...input,
          userId: ctx.userId,
          createdAt: existing?.createdAt ?? now,
          updatedAt: now,
          deletedAt: null,
        };
        preferencesRow.parse(row);
        upsertRow(tx, ctx, 'training_preferences', row);
        return row;
      });
    },
  };
}
