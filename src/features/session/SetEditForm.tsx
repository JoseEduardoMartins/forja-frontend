import { View } from 'react-native';

import type { WorkoutControls } from '@/domain/controls/schema';
import type { SetValues } from '@/domain/tracking/set-validation';
import { Button, Text } from '@/ui';

import { SetFieldRows, useSetFields } from './set-fields';

/** Corrigir uma série já feita (EXE-14): os mesmos campos e a mesma conferência. */
export function SetEditForm({
  controls,
  initial,
  label,
  onSave,
  onCancel,
}: {
  controls: WorkoutControls;
  initial: SetValues;
  /** "Série 2", "Aquecimento". */
  label: string;
  /** Devolve a mensagem quando a gravação é recusada. */
  onSave(values: SetValues): string | null;
  onCancel(): void;
}) {
  const state = useSetFields(controls, initial);
  const save = () => {
    const values = state.read();
    if (!values) return;
    const refused = onSave(values);
    if (refused) state.setError(refused);
  };
  return (
    <View className="gap-2 rounded-lg border-2 border-primary p-3" testID="set-edit">
      <Text className="font-semibold">{`Corrigir ${label.toLowerCase()}`}</Text>
      <SetFieldRows state={state} controls={controls} testIDPrefix="set-edit" />
      {state.error ? (
        <Text accessibilityRole="alert" className="text-danger" testID="set-edit-error">
          {state.error}
        </Text>
      ) : null}
      <Button label="Salvar" onPress={save} testID="set-edit-save" />
      <Button label="Cancelar" variant="ghost" onPress={onCancel} testID="set-edit-cancel" />
    </View>
  );
}
