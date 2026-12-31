import type { ReactNode } from 'react';
import { View } from 'react-native';

import type { OnboardingStep } from '@/domain/onboarding/steps';
import { stepProgress } from '@/domain/onboarding/steps';
import { Button, Screen, StepProgress, Text } from '@/ui';

import { STEP_TEXT } from './labels';

type Props = {
  step: OnboardingStep;
  children: ReactNode;
  /** Sem `onBack`, não há "Voltar" (primeiro passo). */
  onBack?: () => void;
  onNext: () => void;
  /** Continuar fica desabilitado até o passo ter resposta. */
  canContinue?: boolean;
  nextLabel?: string;
};

/** Progresso, título como cabeçalho, o conteúdo do passo e os botões Voltar e Continuar. */
export function StepLayout({
  step,
  children,
  onBack,
  onNext,
  canContinue = true,
  nextLabel = 'Continuar',
}: Props) {
  const text = STEP_TEXT[step];
  const { current, total } = stepProgress(step);
  return (
    <Screen scroll>
      <StepProgress current={current} total={total} />
      <View className="gap-1">
        <Text variant="title">{text.title}</Text>
        {text.subtitle ? <Text variant="muted">{text.subtitle}</Text> : null}
      </View>
      <View className="gap-4">{children}</View>
      <View className="mt-auto flex-row gap-3 pt-4">
        {onBack ? (
          <Button
            label="Voltar"
            variant="secondary"
            onPress={onBack}
            className="flex-1"
            testID="onboarding-back"
          />
        ) : null}
        <Button
          label={nextLabel}
          onPress={onNext}
          disabled={!canContinue}
          className="flex-1"
          testID="onboarding-next"
        />
      </View>
    </Screen>
  );
}
