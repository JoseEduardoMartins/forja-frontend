import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { SuggestionError, type StoredSuggestion } from '@/data/repositories/suggestions';
import type { AdjustOptions } from '@/domain/progression/adjust';
import { parseDecimal } from '@/domain/onboarding/validate';
import { formatDuration, formatKg, formatNumber } from '@/domain/tracking/format';
import { useLocalData } from '@/features/sync/LocalDataProvider';
import { Button, Text, TextField } from '@/ui';

/**
 * O que a sugestão faz, em texto: aumentar e reduzir não dependem da cor (A11Y-02). A seta é só
 * enfeite; o leitor de tela lê a palavra.
 */
export const ACTION_LABELS: Record<StoredSuggestion['action'], { arrow: string; text: string }> = {
  increase: { arrow: '▲', text: 'Aumentar' },
  decrease: { arrow: '▼', text: 'Reduzir' },
  harder_variation: { arrow: '▲', text: 'Variação mais difícil' },
  easier_variation: { arrow: '▼', text: 'Variação mais fácil' },
  swap: { arrow: '!', text: 'Trocar por dor' },
  maintain: { arrow: '=', text: 'Manter' },
};

const STATUS_TEXT: Record<Exclude<StoredSuggestion['status'], 'pending'>, string> = {
  accepted: 'Aceita',
  dismissed: 'Ignorada',
};

const showValue = (options: AdjustOptions, value: number) =>
  options.variable === 'load'
    ? formatKg(value)
    : options.variable === 'time'
      ? formatDuration(value)
      : formatNumber(value);

const FIELD_LABEL: Record<AdjustOptions['variable'], string> = {
  load: 'Carga, em kg',
  reps: 'Repetições (o máximo da faixa)',
  time: 'Tempo, em segundos (o máximo da faixa)',
};

/**
 * Uma sugestão de progressão com o motivo (PRO-41) e as ações da seção 7 do original: Aceitar,
 * Ajustar valor e Ignorar. Variação não tem ajuste; a troca por dor abre a troca em Meu treino
 * (decisão 135); "manter" só informa (decisão 130). O resultado de aceitar, e o aviso de quando o
 * treino mudou desde a sugestão (decisão 133), vão por `onNotice`: a sugestão sai das pendentes.
 */
export function SuggestionCard({
  suggestion,
  onNotice,
}: {
  suggestion: StoredSuggestion;
  onNotice(message: string): void;
}) {
  const { repositories, now } = useLocalData();
  const [adjust, setAdjust] = useState<{ options: AdjustOptions; text: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const testID = `suggestion-${suggestion.id}`;
  const label = ACTION_LABELS[suggestion.action];
  const pending = suggestion.status === 'pending';

  const run = (action: () => string | null) => {
    setError(null);
    try {
      const notice = action();
      setAdjust(null);
      if (notice) onNotice(notice);
    } catch (e) {
      if (e instanceof SuggestionError && e.code === 'stale') {
        onNotice(`${e.message}. Confira ${suggestion.exerciseName} em Meu treino.`);
      } else if (e instanceof SuggestionError && e.code === 'invalid') setError(e.message);
      else setError('Não foi possível aplicar. Tente de novo.');
    }
  };

  const openAdjust = () => {
    const options = repositories.suggestions.adjustOptions(suggestion.id);
    if (!options) return;
    const start = suggestion.suggestedValue;
    setError(null);
    setAdjust({
      options,
      text: start === null ? '' : String(start).replace('.', ','),
    });
  };

  const accept = (value?: number) =>
    run(() =>
      repositories.suggestions.accept(suggestion.id, value) === 'accepted'
        ? `Treino atualizado: ${suggestion.exerciseName}.`
        : `O treino já estava assim: ${suggestion.exerciseName}.`,
    );

  const changesPlan =
    suggestion.action === 'increase' ||
    suggestion.action === 'decrease' ||
    suggestion.action === 'harder_variation' ||
    suggestion.action === 'easier_variation';
  const adjustable = suggestion.action === 'increase' || suggestion.action === 'decrease';

  return (
    <View className="gap-2 rounded-xl border border-border bg-surface p-4" testID={testID}>
      <View className="flex-row items-center gap-2">
        <Text className="font-semibold" accessibilityElementsHidden importantForAccessibility="no">
          {label.arrow}
        </Text>
        <Text
          variant="heading"
          className="flex-1"
          testID={`${testID}-title`}
        >{`${suggestion.exerciseName}: ${label.text}`}</Text>
      </View>
      <Text testID={`${testID}-message`}>{suggestion.message}</Text>
      {!pending ? (
        <Text variant="caption" testID={`${testID}-status`}>
          {STATUS_TEXT[suggestion.status as keyof typeof STATUS_TEXT]}
        </Text>
      ) : null}
      {error ? (
        <Text accessibilityRole="alert" className="text-danger" testID={`${testID}-error`}>
          {error}
        </Text>
      ) : null}
      {pending && adjust ? (
        <View className="gap-2" testID={`${testID}-adjust`}>
          {adjust.options.kind === 'list' ? (
            <>
              <Text>Escolha um dos pesos deste ambiente:</Text>
              <View className="flex-row flex-wrap gap-2">
                {adjust.options.values.map((kg) => (
                  <Button
                    key={kg}
                    label={formatKg(kg)}
                    variant="secondary"
                    onPress={() => accept(kg)}
                    testID={`${testID}-load-${kg}`}
                  />
                ))}
              </View>
            </>
          ) : (
            <>
              <TextField
                label={FIELD_LABEL[adjust.options.variable]}
                hint={`De ${showValue(adjust.options, adjust.options.min)} a ${showValue(adjust.options, adjust.options.max)}${
                  adjust.options.stepKg
                    ? `, de ${formatKg(adjust.options.stepKg)} em ${formatKg(adjust.options.stepKg)}`
                    : ''
                }.`}
                keyboardType={adjust.options.variable === 'load' ? 'decimal-pad' : 'number-pad'}
                value={adjust.text}
                onChangeText={(text) => setAdjust({ ...adjust, text })}
                testID={`${testID}-value`}
              />
              <Button
                label="Aplicar este valor"
                onPress={() =>
                  accept(
                    parseDecimal(adjust.text, adjust.options.variable === 'load' ? 2 : 0) ??
                      Number.NaN,
                  )
                }
                testID={`${testID}-apply`}
              />
            </>
          )}
          <Button
            label="Cancelar"
            variant="ghost"
            onPress={() => {
              setAdjust(null);
              setError(null);
            }}
            testID={`${testID}-adjust-cancel`}
          />
        </View>
      ) : null}
      {pending && !adjust && changesPlan ? (
        <>
          <Button
            label="Aceitar"
            accessibilityLabel={`Aceitar: ${suggestion.exerciseName}`}
            onPress={() => accept()}
            testID={`${testID}-accept`}
          />
          {adjustable ? (
            <Button
              label="Ajustar valor"
              variant="secondary"
              accessibilityLabel={`Ajustar valor: ${suggestion.exerciseName}`}
              onPress={openAdjust}
              testID={`${testID}-adjust-open`}
            />
          ) : null}
        </>
      ) : null}
      {pending && suggestion.action === 'swap' ? (
        <Button
          label="Trocar no treino"
          accessibilityLabel={`Trocar no treino: ${suggestion.exerciseName}`}
          onPress={() =>
            router.push(
              `/workout?swap=${suggestion.workoutExerciseId}&suggestion=${suggestion.id}&at=${encodeURIComponent(now())}`,
            )
          }
          testID={`${testID}-swap`}
        />
      ) : null}
      {pending && !adjust && suggestion.action !== 'maintain' ? (
        <Button
          label="Ignorar"
          variant="ghost"
          accessibilityLabel={`Ignorar: ${suggestion.exerciseName}`}
          onPress={() =>
            run(() => {
              repositories.suggestions.dismiss(suggestion.id);
              return null;
            })
          }
          testID={`${testID}-dismiss`}
        />
      ) : null}
    </View>
  );
}

/**
 * Sugestões em lista, com o aviso do que aconteceu na última ação. O aviso fica aqui porque a
 * sugestão aceita ou recusada deixa de estar pendente e pode sair da lista (decisão 133).
 */
export function SuggestionList({
  suggestions,
  title,
  testID,
}: {
  suggestions: readonly StoredSuggestion[];
  title: string;
  testID: string;
}) {
  const [notice, setNotice] = useState<string | null>(null);
  if (suggestions.length === 0 && !notice) return null;
  return (
    <View className="gap-3" testID={testID}>
      {suggestions.length > 0 ? <Text variant="heading">{title}</Text> : null}
      {notice ? (
        <Text
          accessibilityRole="alert"
          accessibilityLiveRegion="polite"
          testID={`${testID}-notice`}
        >
          {notice}
        </Text>
      ) : null}
      {suggestions.map((s) => (
        <SuggestionCard key={s.id} suggestion={s} onNotice={setNotice} />
      ))}
    </View>
  );
}
