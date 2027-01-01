import { useRef, useState } from 'react';
import { View } from 'react-native';

import type { SessionEndPreview } from '@/data/repositories/session-end';
import { SessionError, type SessionView } from '@/data/repositories/sessions';
import { useLocalData } from '@/features/sync/LocalDataProvider';
import { Button, Text } from '@/ui';

import { remaining, workingSets } from './SessionExerciseCard';

type Step = { kind: 'idle' } | { kind: 'finish'; preview: SessionEndPreview } | { kind: 'discard' };

const missingSets = (session: SessionView) =>
  session.exercises
    .filter(remaining)
    .reduce((sum, e) => sum + e.prescription.sets - workingSets(e).length, 0);

/**
 * Concluir ou descartar a sessão. Concluir mostra o que falta e o que pode ir para o treino do
 * plano; só "Atualizar o treino" grava no plano (decisão 118). Descartar pede confirmação e deixa
 * a sessão abandonada, com as séries (decisão 111). Nos dois casos volta para Hoje (decisão 120).
 */
export function FinishPanel({
  session,
  onClosed,
}: {
  session: SessionView;
  /** A sessão terminou: encerra o descanso e volta para Hoje. */
  onClosed(): void;
}) {
  const { repositories } = useLocalData();
  const [step, setStep] = useState<Step>({ kind: 'idle' });
  const [error, setError] = useState<string | null>(null);
  /** O segundo toque de um toque duplo não conclui de novo. */
  const closing = useRef(false);

  const close = (run: () => void) => {
    if (closing.current) return;
    closing.current = true;
    try {
      run();
    } catch (e) {
      closing.current = false;
      setError(
        e instanceof SessionError && e.code === 'finished'
          ? 'Este treino já terminou em outro aparelho. Volte para Hoje.'
          : 'Não foi possível concluir. Tente de novo.',
      );
      return;
    }
    onClosed();
  };

  const finish = (apply: readonly string[]) =>
    close(() => repositories.sessionEnd.finish(session.id, apply));

  const errorText = error ? (
    <Text accessibilityRole="alert" className="text-danger" testID="session-finish-error">
      {error}
    </Text>
  ) : null;

  if (step.kind === 'discard') {
    return (
      <View className="gap-2 rounded-xl border-2 border-danger p-4" testID="session-discard-panel">
        <Text testID="session-discard-question">
          Descartar este treino? As séries ficam guardadas, mas ele não conta como feito.
        </Text>
        {errorText}
        <Button
          label="Descartar"
          variant="danger"
          onPress={() => close(() => repositories.sessions.abandon(session.id))}
          testID="session-discard-confirm"
        />
        <Button
          label="Manter"
          variant="secondary"
          onPress={() => setStep({ kind: 'idle' })}
          testID="session-discard-cancel"
        />
      </View>
    );
  }

  if (step.kind === 'finish') {
    const { changes, blocked } = step.preview;
    const missing = missingSets(session);
    return (
      <View
        className="gap-3 rounded-xl border-2 border-primary p-4"
        accessibilityLiveRegion="polite"
        testID="session-finish-panel"
      >
        <Text variant="heading">Concluir o treino</Text>
        {missing > 0 ? (
          <Text testID="session-finish-missing">
            {missing === 1
              ? 'Falta 1 série. Ela fica sem registro.'
              : `Faltam ${missing} séries. Elas ficam sem registro.`}
          </Text>
        ) : null}
        {changes.length > 0 ? (
          <View className="gap-1" testID="session-changes">
            <Text className="font-semibold">
              Você mudou o treino nesta sessão. Levar para o plano?
            </Text>
            {changes.map((c, i) => (
              <Text key={c.sessionExerciseId} testID={`session-change-${i}`}>
                {`• ${c.text}`}
              </Text>
            ))}
          </View>
        ) : null}
        {blocked.map((b, i) => (
          <Text key={b.sessionExerciseId} variant="caption" testID={`session-blocked-${i}`}>
            {b.text}
          </Text>
        ))}
        {errorText}
        {changes.length > 0 ? (
          <>
            <Button
              label="Atualizar o treino e concluir"
              onPress={() => finish(changes.map((c) => c.sessionExerciseId))}
              testID="session-finish-update"
            />
            <Button
              label="Concluir sem mudar o treino"
              variant="secondary"
              onPress={() => finish([])}
              testID="session-finish-only"
            />
          </>
        ) : (
          <Button label="Concluir" onPress={() => finish([])} testID="session-finish-confirm" />
        )}
        <Button
          label="Voltar ao treino"
          variant="ghost"
          onPress={() => setStep({ kind: 'idle' })}
          testID="session-finish-cancel"
        />
      </View>
    );
  }

  return (
    <View className="gap-2">
      {errorText}
      <Button
        label="Concluir treino"
        onPress={() => {
          setError(null);
          setStep({ kind: 'finish', preview: repositories.sessionEnd.preview(session.id) });
        }}
        testID="session-finish"
      />
      <Button
        label="Descartar treino"
        variant="ghost"
        onPress={() => {
          setError(null);
          setStep({ kind: 'discard' });
        }}
        testID="session-discard"
      />
    </View>
  );
}
