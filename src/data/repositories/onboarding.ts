import { completeAnswers, type CompleteAnswers } from '@/domain/onboarding/complete';
import { CONSENT_VERSION } from '@/domain/profile/consent';
import type { OnboardingAnswers } from '@/domain/onboarding/steps';

import { writeTogether, type LocalContext } from '../local/context';
import { createBodyMeasurementsRepository } from './body-measurements';
import { createEnvironmentsRepository } from './environments';
import { createHealthScreeningsRepository } from './health-screenings';
import { createLimitationsRepository } from './limitations';
import { createOnboardingDraftStore } from './onboarding-draft';
import { createPreferencesRepository, createProfileRepository } from './profile';

export class OnboardingIncompleteError extends Error {
  constructor() {
    super('o questionário ainda tem passos sem resposta');
    this.name = 'OnboardingIncompleteError';
  }
}

/**
 * Conclui o questionário numa transação só (decisão 66): perfil, preferências, primeira medida de
 * peso, limitações, o primeiro ambiente como padrão (decisão 72) e, com o aceite, a triagem. Por
 * fim apaga o rascunho. Se algo for recusado, nada fica gravado nem vai para a fila.
 */
export function completeOnboarding(ctx: LocalContext, answers: OnboardingAnswers): CompleteAnswers {
  const complete = completeAnswers(answers);
  if (!complete) throw new OnboardingIncompleteError();
  writeTogether(ctx, (inner) => {
    const now = inner.now();
    createProfileRepository(inner).save({
      name: complete.name,
      birthDate: complete.birthDate,
      heightCm: complete.heightCm,
      sex: complete.sex,
      experienceLevel: complete.level,
      onboardingCompletedAt: now,
    });
    createPreferencesRepository(inner).save({
      goal: complete.goal,
      daysPerWeek: complete.daysPerWeek,
      sessionMinutes: complete.sessionMinutes,
      trainingStyle: complete.trainingStyle,
      priorityMuscleIds: complete.priorityMuscleIds,
    });
    createBodyMeasurementsRepository(inner).add({ weightKg: complete.weightKg, measuredAt: now });
    createLimitationsRepository(inner).replace(
      complete.limitations.map((bodyArea) => ({ bodyArea })),
    );
    const { templateSlug: _template, ...environment } = complete.environment;
    createEnvironmentsRepository(inner).create({ ...environment, isDefault: true });
    if (complete.screening && complete.consentAcceptedAt) {
      createHealthScreeningsRepository(inner).record({
        answers: complete.screening,
        consent: { version: CONSENT_VERSION, acceptedAt: complete.consentAcceptedAt },
      });
    }
    createOnboardingDraftStore(inner.db).clear();
  });
  return complete;
}
