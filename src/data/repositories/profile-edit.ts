import type { ProfileValue } from '@/domain/onboarding/validate';

import { writeTogether, type LocalContext } from '../local/context';
import { createBodyMeasurementsRepository } from './body-measurements';
import {
  createPreferencesRepository,
  createProfileRepository,
  type Profile,
  type TrainingPreferences,
  type TrainingPreferencesInput,
} from './profile';

export type PreferencesEdit = Required<TrainingPreferencesInput> & {
  experienceLevel: NonNullable<Profile['experienceLevel']>;
};

const samePreferences = (
  edit: PreferencesEdit,
  current: TrainingPreferences | null,
  level: Profile['experienceLevel'],
) =>
  current !== null &&
  level === edit.experienceLevel &&
  current.goal === edit.goal &&
  current.daysPerWeek === edit.daysPerWeek &&
  current.sessionMinutes === edit.sessionMinutes &&
  current.trainingStyle === edit.trainingStyle &&
  current.priorityMuscleIds.length === edit.priorityMuscleIds.length &&
  [...current.priorityMuscleIds].sort().join() === [...edit.priorityMuscleIds].sort().join();

/**
 * Editar o perfil pela tela (decisão 152). Os dados e o peso vão juntos, numa transação; o peso
 * novo entra como nova medida e as anteriores ficam. As preferências, com o nível, não mexem no
 * plano: `changed` diz se vale avisar para gerar um treino novo.
 */
export function createProfileEditor(ctx: LocalContext) {
  return {
    saveData(value: ProfileValue): { weightAdded: boolean } {
      return writeTogether(ctx, (inner) => {
        const profile = createProfileRepository(inner);
        const current = profile.get();
        const data = {
          name: value.name,
          birthDate: value.birthDate,
          heightCm: value.heightCm,
          sex: value.sex,
        };
        // Sem mudança, nada vai para a fila.
        const changed =
          current === null ||
          (Object.keys(data) as (keyof typeof data)[]).some((key) => current[key] !== data[key]);
        if (changed) profile.save(data);
        const measurements = createBodyMeasurementsRepository(inner);
        if (measurements.current()?.weightKg === value.weightKg) return { weightAdded: false };
        measurements.add({ weightKg: value.weightKg, measuredAt: inner.now() });
        return { weightAdded: true };
      });
    },

    savePreferences(edit: PreferencesEdit): { changed: boolean } {
      return writeTogether(ctx, (inner) => {
        const profile = createProfileRepository(inner);
        const preferences = createPreferencesRepository(inner);
        const changed = !samePreferences(
          edit,
          preferences.get(),
          profile.get()?.experienceLevel ?? null,
        );
        if (!changed) return { changed };
        const { experienceLevel, ...rest } = edit;
        profile.save({ experienceLevel });
        preferences.save(rest);
        return { changed };
      });
    },
  };
}
