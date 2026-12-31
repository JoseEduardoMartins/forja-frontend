import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BackHandler } from 'react-native';

import {
  nextStep,
  previousStep,
  type OnboardingAnswers,
  type OnboardingDraft,
} from '@/domain/onboarding/steps';
import { useLocalData } from '@/features/sync/LocalDataProvider';
import { Text } from '@/ui';

import { StepLayout } from './StepLayout';
import {
  DaysStep,
  DurationStep,
  GoalStep,
  LevelStep,
  LimitationsStep,
  PrioritiesStep,
  StyleStep,
} from './steps/ChoiceSteps';
import { ProfileStep } from './steps/ProfileStep';
import type { StepProps } from './steps/types';

/**
 * O questionário inicial, uma pergunta por tela (decisão 65). Cada resposta vai para o rascunho
 * deste aparelho, e reabrir o app retoma no passo onde parou (decisão 66).
 */
export function OnboardingScreen() {
  const { repositories, today } = useLocalData();
  const store = repositories.onboardingDraft;
  const [draft, setDraft] = useState<OnboardingDraft>(() => store.get());
  // O rascunho mais recente, para os toques seguidos não trabalharem com uma cópia velha.
  const latest = useRef(draft);

  const persist = useCallback(
    (next: OnboardingDraft) => {
      latest.current = next;
      store.save(next);
      setDraft(next);
    },
    [store],
  );

  const update = useCallback(
    (patch: Partial<OnboardingAnswers>) =>
      persist({ ...latest.current, answers: { ...latest.current.answers, ...patch } }),
    [persist],
  );

  const goNext = useCallback(
    (patch: Partial<OnboardingAnswers> = {}) => {
      const current = latest.current;
      persist({
        step: nextStep(current.step) ?? current.step,
        answers: { ...current.answers, ...patch },
      });
    },
    [persist],
  );

  const previous = previousStep(draft.step);
  const goBack = useMemo(
    () => (previous ? () => persist({ ...latest.current, step: previous }) : undefined),
    [previous, persist],
  );

  // Voltar do Android volta um passo; no primeiro, segue o comportamento do sistema.
  useEffect(() => {
    if (!goBack) return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      goBack();
      return true;
    });
    return () => subscription.remove();
  }, [goBack]);

  const muscles = useMemo(() => repositories.catalog.muscleGroups(), [repositories]);
  const props: StepProps = { answers: draft.answers, update, next: goNext, back: goBack };

  switch (draft.step) {
    case 'profile':
      return <ProfileStep key="profile" {...props} today={today} />;
    case 'goal':
      return <GoalStep key="goal" {...props} />;
    case 'level':
      return <LevelStep key="level" {...props} />;
    case 'days':
      return <DaysStep key="days" {...props} />;
    case 'duration':
      return <DurationStep key="duration" {...props} />;
    case 'style':
      return <StyleStep key="style" {...props} />;
    case 'priorities':
      return <PrioritiesStep key="priorities" {...props} muscles={muscles} />;
    case 'limitations':
      return <LimitationsStep key="limitations" {...props} />;
    default:
      // Ambiente, consentimento e triagem chegam nas partes 5c e 5d.
      return (
        <StepLayout
          key={draft.step}
          step={draft.step}
          onBack={goBack}
          onNext={() => {}}
          canContinue={false}
        >
          <Text variant="muted">Este passo ainda está em construção.</Text>
        </StepLayout>
      );
  }
}
