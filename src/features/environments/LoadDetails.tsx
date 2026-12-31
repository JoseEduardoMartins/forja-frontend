import { useState } from 'react';
import { View } from 'react-native';

import {
  formatLoadList,
  parseLoad,
  parseLoadList,
  setItemDetails,
  type FormItem,
} from '@/domain/environment/form';
import type { Equipment } from '@/domain/types';
import { Text, TextField } from '@/ui';

import type { EnvironmentFormController, LoadField } from './useEnvironmentForm';

const LOADS_ERROR = 'Use números maiores que zero, separados por ponto e vírgula. Ex.: 2; 4; 6,5.';
const LOAD_ERROR = 'Use um número maior que zero. Ex.: 2,5.';
const formatOne = (kg: number | null) => (kg === null ? '' : String(kg).replace('.', ','));

/**
 * Pesos disponíveis, menor aumento e carga máxima de um equipamento com carga. Tudo opcional
 * (decisão 73): vazio é "sem detalhe", e o app não inventa limites (AMB-13).
 */
export function LoadDetails({
  equipment,
  item,
  controller,
}: {
  equipment: Equipment;
  item: FormItem;
  controller: EnvironmentFormController;
}) {
  const [texts, setTexts] = useState({
    loads: formatLoadList(item.availableLoadsKg),
    step: formatOne(item.loadStepKg),
    max: formatOne(item.maxLoadKg),
  });
  const [bad, setBad] = useState<Record<LoadField, boolean>>({
    loads: false,
    step: false,
    max: false,
  });

  const change = (field: LoadField, text: string) => {
    setTexts((t) => ({ ...t, [field]: text }));
    const parsed = field === 'loads' ? parseLoadList(text) : parseLoad(text);
    const invalid = parsed === undefined;
    setBad((b) => ({ ...b, [field]: invalid }));
    controller.setFieldInvalid(equipment.id, field, invalid);
    if (invalid) return;
    const key = { loads: 'availableLoadsKg', step: 'loadStepKg', max: 'maxLoadKg' }[field];
    controller.setForm((form) => setItemDetails(form, equipment.id, { [key]: parsed }));
  };

  return (
    <View className="gap-3 rounded-xl border border-border p-3" testID={`loads-${equipment.slug}`}>
      <Text variant="heading">{equipment.name}</Text>
      <TextField
        label="Pesos disponíveis (kg)"
        hint="Separe com ponto e vírgula. Ex.: 2; 4; 6,5"
        value={texts.loads}
        onChangeText={(t) => change('loads', t)}
        error={bad.loads ? LOADS_ERROR : undefined}
        keyboardType="numbers-and-punctuation"
        testID={`loads-${equipment.slug}-list`}
      />
      <TextField
        label="Menor aumento (kg)"
        value={texts.step}
        onChangeText={(t) => change('step', t)}
        error={bad.step ? LOAD_ERROR : undefined}
        keyboardType="decimal-pad"
        testID={`loads-${equipment.slug}-step`}
      />
      <TextField
        label="Carga máxima (kg)"
        value={texts.max}
        onChangeText={(t) => change('max', t)}
        error={bad.max ? LOAD_ERROR : undefined}
        keyboardType="decimal-pad"
        testID={`loads-${equipment.slug}-max`}
      />
    </View>
  );
}
