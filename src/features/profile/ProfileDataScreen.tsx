import { router } from 'expo-router';
import { useState } from 'react';

import {
  formatBirthDate,
  formatDecimal,
  validateProfileStep,
  type ProfileErrors,
  type ProfileInput,
} from '@/domain/onboarding/validate';
import { ProfileFields } from '@/features/onboarding/ProfileFields';
import { useLocalData } from '@/features/sync/LocalDataProvider';
import { Button, Screen, Text } from '@/ui';

const close = () => (router.canGoBack() ? router.back() : router.replace('/profile'));

/**
 * Editar os dados pelo Perfil (decisão 152), com as mesmas regras do questionário: 18 anos ou mais.
 * Peso diferente do atual entra como nova medida; as anteriores ficam.
 */
export function ProfileDataScreen() {
  const { repositories, today } = useLocalData();
  const [input, setInput] = useState<ProfileInput>(() => {
    const profile = repositories.profile.get();
    const weight = repositories.measurements.current()?.weightKg;
    return {
      name: profile?.name ?? '',
      birthDate: profile?.birthDate ? formatBirthDate(profile.birthDate) : '',
      heightCm: profile?.heightCm != null ? formatDecimal(profile.heightCm) : '',
      weightKg: weight !== undefined ? formatDecimal(weight) : '',
      sex: (profile?.sex as ProfileInput['sex']) ?? null,
    };
  });
  const [errors, setErrors] = useState<ProfileErrors>({});

  const change = (field: keyof ProfileErrors, value: string) => {
    setInput((current) => ({ ...current, [field]: value }));
    setErrors((current) => ({ ...current, [field]: undefined }));
  };

  const save = () => {
    const result = validateProfileStep(input, today());
    if (!result.ok) return setErrors(result.errors);
    repositories.profileEditor.saveData(result.value);
    close();
  };

  return (
    <Screen scroll>
      <Text variant="title">Seus dados</Text>
      <ProfileFields
        input={input}
        errors={errors}
        onChange={change}
        onSex={(sex) => setInput((c) => ({ ...c, sex }))}
      />
      <Button label="Salvar" onPress={save} testID="profile-save" />
      <Button label="Cancelar" variant="secondary" onPress={close} testID="profile-cancel" />
    </Screen>
  );
}
