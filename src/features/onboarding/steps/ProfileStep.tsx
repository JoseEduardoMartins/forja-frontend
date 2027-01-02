import { useState } from 'react';

import {
  formatBirthDate,
  formatDecimal,
  validateProfileStep,
  type ProfileErrors,
  type ProfileInput,
} from '@/domain/onboarding/validate';

import { ProfileFields } from '../ProfileFields';
import { StepLayout } from '../StepLayout';
import type { StepProps } from './types';

/** Nome, nascimento, altura, peso e sexo (opcional). Menor de 18 anos não avança (decisão 67). */
export function ProfileStep({ answers, next, back, today }: StepProps & { today(): string }) {
  const [input, setInput] = useState<ProfileInput>(() => ({
    name: answers.name ?? '',
    birthDate: answers.birthDate ? formatBirthDate(answers.birthDate) : '',
    heightCm: answers.heightCm !== undefined ? formatDecimal(answers.heightCm) : '',
    weightKg: answers.weightKg !== undefined ? formatDecimal(answers.weightKg) : '',
    sex: answers.sex ?? null,
  }));
  const [errors, setErrors] = useState<ProfileErrors>({});

  const change = (field: keyof ProfileErrors, value: string) => {
    setInput((current) => ({ ...current, [field]: value }));
    setErrors((current) => ({ ...current, [field]: undefined }));
  };

  const submit = () => {
    const result = validateProfileStep(input, today());
    if (!result.ok) return setErrors(result.errors);
    next(result.value);
  };

  return (
    <StepLayout step="profile" onBack={back} onNext={submit}>
      <ProfileFields
        input={input}
        errors={errors}
        onChange={change}
        onSex={(sex) => setInput((c) => ({ ...c, sex }))}
      />
    </StepLayout>
  );
}
