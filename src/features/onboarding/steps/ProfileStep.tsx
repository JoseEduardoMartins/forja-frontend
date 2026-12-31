import { useState } from 'react';

import {
  formatBirthDate,
  formatDecimal,
  maskBirthDate,
  validateProfileStep,
  type ProfileErrors,
  type ProfileInput,
} from '@/domain/onboarding/validate';
import { SingleChoice, TextField } from '@/ui';

import { SEX_OPTIONS } from '../labels';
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
      <TextField
        label="Nome"
        value={input.name}
        onChangeText={(v) => change('name', v)}
        error={errors.name}
        autoComplete="name"
        textContentType="name"
        testID="profile-name"
      />
      <TextField
        label="Data de nascimento"
        placeholder="DD/MM/AAAA"
        value={input.birthDate}
        onChangeText={(v) => change('birthDate', maskBirthDate(v))}
        error={errors.birthDate}
        keyboardType="number-pad"
        maxLength={10}
        autoComplete="birthdate-full"
        testID="profile-birth-date"
      />
      <TextField
        label="Altura (cm)"
        value={input.heightCm}
        onChangeText={(v) => change('heightCm', v)}
        error={errors.heightCm}
        keyboardType="decimal-pad"
        testID="profile-height"
      />
      <TextField
        label="Peso (kg)"
        hint="Use vírgula para os decimais, como 72,5."
        value={input.weightKg}
        onChangeText={(v) => change('weightKg', v)}
        error={errors.weightKg}
        keyboardType="decimal-pad"
        testID="profile-weight"
      />
      <SingleChoice
        label="Sexo (opcional)"
        options={SEX_OPTIONS}
        value={input.sex ?? 'unset'}
        onChange={(v) => setInput((c) => ({ ...c, sex: v === 'unset' ? null : v }))}
        testID="profile-sex"
      />
    </StepLayout>
  );
}
