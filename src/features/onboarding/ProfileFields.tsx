import { maskBirthDate, type ProfileErrors, type ProfileInput } from '@/domain/onboarding/validate';
import { SingleChoice, TextField } from '@/ui';

import { SEX_OPTIONS } from './labels';

type Props = {
  input: ProfileInput;
  errors: ProfileErrors;
  onChange(field: keyof ProfileErrors, value: string): void;
  onSex(sex: ProfileInput['sex']): void;
};

/** Nome, nascimento, altura, peso e sexo (opcional): no questionário e no Perfil (decisão 152). */
export function ProfileFields({ input, errors, onChange, onSex }: Props) {
  return (
    <>
      <TextField
        label="Nome"
        value={input.name}
        onChangeText={(v) => onChange('name', v)}
        error={errors.name}
        autoComplete="name"
        textContentType="name"
        testID="profile-name"
      />
      <TextField
        label="Data de nascimento"
        placeholder="DD/MM/AAAA"
        value={input.birthDate}
        onChangeText={(v) => onChange('birthDate', maskBirthDate(v))}
        error={errors.birthDate}
        keyboardType="number-pad"
        maxLength={10}
        autoComplete="birthdate-full"
        testID="profile-birth-date"
      />
      <TextField
        label="Altura (cm)"
        value={input.heightCm}
        onChangeText={(v) => onChange('heightCm', v)}
        error={errors.heightCm}
        keyboardType="decimal-pad"
        testID="profile-height"
      />
      <TextField
        label="Peso (kg)"
        hint="Use vírgula para os decimais, como 72,5."
        value={input.weightKg}
        onChangeText={(v) => onChange('weightKg', v)}
        error={errors.weightKg}
        keyboardType="decimal-pad"
        testID="profile-weight"
      />
      <SingleChoice
        label="Sexo (opcional)"
        options={SEX_OPTIONS}
        value={input.sex ?? 'unset'}
        onChange={(v) => onSex(v === 'unset' ? null : v)}
        testID="profile-sex"
      />
    </>
  );
}
