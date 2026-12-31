import { useCallback } from 'react';

import {
  EMPTY_ENVIRONMENT_FORM,
  formFromEnvironment,
  toEnvironmentDraft,
  type EnvironmentFormState,
} from '@/domain/environment/form';
import { EnvironmentForm } from '@/features/environments/EnvironmentForm';
import { useEnvironmentCatalog } from '@/features/environments/useCatalog';
import { useEnvironmentForm } from '@/features/environments/useEnvironmentForm';

import { StepLayout } from '../StepLayout';
import type { StepProps } from './types';

/**
 * Passo 9: o primeiro ambiente, que vira o padrão ao concluir (decisão 72). Cada mudança fica no
 * rascunho, e fechar o app volta com a lista como estava (decisão 66).
 */
export function EnvironmentStep({
  answers,
  update,
  next,
  back,
  now,
}: StepProps & { now(): string }) {
  const { catalog, templates } = useEnvironmentCatalog();
  const save = useCallback(
    (form: EnvironmentFormState) => {
      if (form.type) update({ environment: toEnvironmentDraft(form) });
    },
    [update],
  );
  const controller = useEnvironmentForm(
    () => (answers.environment ? formFromEnvironment(answers.environment) : EMPTY_ENVIRONMENT_FORM),
    save,
  );
  return (
    <StepLayout
      step="environment"
      onBack={back}
      onNext={() => next({ environment: toEnvironmentDraft(controller.latest.current) })}
      canContinue={controller.canSave}
    >
      <EnvironmentForm catalog={catalog} templates={templates} controller={controller} now={now} />
    </StepLayout>
  );
}
