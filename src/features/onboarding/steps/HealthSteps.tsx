import { ConsentContent } from '@/features/health/ConsentContent';
import { allAnswered, ScreeningQuestions } from '@/features/health/ScreeningQuestions';

import { StepLayout } from '../StepLayout';
import type { StepProps } from './types';

type FinishProps = StepProps & {
  /** Guarda as respostas e conclui o questionário. */
  finish(patch: StepProps['answers']): void;
  error: string | null;
  now(): string;
};

/**
 * O consentimento vem antes das perguntas de saúde (decisão 65). "Não aceito" conclui o
 * questionário sem a triagem: nada de saúde é guardado (decisão 71).
 */
export function ConsentStep({ next, back, finish, error, now }: FinishProps) {
  return (
    <StepLayout
      step="consent"
      onBack={back}
      onNext={() => next({ consentAcceptedAt: now() })}
      nextLabel="Aceito"
      secondary={{
        label: 'Não aceito',
        onPress: () => finish({ consentAcceptedAt: null, screening: undefined }),
        testID: 'consent-decline',
      }}
      error={error}
    >
      <ConsentContent />
    </StepLayout>
  );
}

/** As seis perguntas. Qualquer "sim" conclui do mesmo jeito; Hoje mostra o bloqueio (decisão 70). */
export function ScreeningStep({ answers, update, back, finish, error }: FinishProps) {
  const screening = answers.screening ?? {};
  return (
    <StepLayout
      step="screening"
      onBack={back}
      onNext={() => finish({})}
      nextLabel="Concluir"
      canContinue={allAnswered(screening)}
      error={error}
    >
      <ScreeningQuestions
        answers={screening}
        onChange={(key, value) => update({ screening: { ...screening, [key]: value } })}
      />
    </StepLayout>
  );
}
