import { eq } from 'drizzle-orm';

import {
  EMPTY_DRAFT,
  onboardingDraftSchema,
  type OnboardingDraft,
} from '@/domain/onboarding/steps';

import type { LocalDb } from '../local/catalog';
import { localMeta } from '../local/schema';

export const ONBOARDING_DRAFT_KEY = 'onboarding.draft';

/**
 * O rascunho do questionário fica só neste aparelho, sem ir para a fila (decisão 66). O banco é
 * da conta e é apagado ao sair, junto com o rascunho. Rascunho ilegível recomeça do zero.
 */
export function createOnboardingDraftStore(db: LocalDb) {
  return {
    get(): OnboardingDraft {
      const raw = db
        .select({ value: localMeta.value })
        .from(localMeta)
        .where(eq(localMeta.key, ONBOARDING_DRAFT_KEY))
        .get()?.value;
      if (!raw) return EMPTY_DRAFT;
      try {
        const parsed = onboardingDraftSchema.safeParse(JSON.parse(raw));
        return parsed.success ? parsed.data : EMPTY_DRAFT;
      } catch {
        return EMPTY_DRAFT;
      }
    },

    save(draft: OnboardingDraft): void {
      const value = JSON.stringify(onboardingDraftSchema.parse(draft));
      db.insert(localMeta)
        .values({ key: ONBOARDING_DRAFT_KEY, value })
        .onConflictDoUpdate({ target: localMeta.key, set: { value } })
        .run();
    },

    clear(): void {
      db.delete(localMeta).where(eq(localMeta.key, ONBOARDING_DRAFT_KEY)).run();
    },
  };
}
