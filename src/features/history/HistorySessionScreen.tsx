import { router } from 'expo-router';
import { View } from 'react-native';

import type { SessionExercise } from '@/data/repositories/sessions';
import { formatDate, localDate } from '@/domain/time/dates';
import { formatSet } from '@/domain/tracking/format';
import { environmentFromSnapshot } from '@/domain/tracking/snapshot';
import { useLocalData } from '@/features/sync/LocalDataProvider';
import { Button, ErrorState, Screen, Text } from '@/ui';

import { SummaryRecords, SummaryTotals } from './SummaryParts';

const EFFORT_TEXT = { easy: 'Leve', right: 'Ideal', hard: 'Pesado' } as const;

const back = () => (router.canGoBack() ? router.back() : router.replace('/history'));

function ExerciseBlock({ exercise, index }: { exercise: SessionExercise; index: number }) {
  const id = `detail-exercise-${index}`;
  // Só as séries feitas, na ordem em que foram feitas; o aquecimento fica marcado (decisão 117).
  const done = exercise.sets.filter((s) => s.completedAt !== null);
  // O número de cada série de trabalho, sem contar o aquecimento.
  const numbers = done.map((_, i) => done.slice(0, i + 1).filter((s) => !s.isWarmup).length);
  const notes = [
    exercise.skipped ? 'Pulado' : null,
    exercise.effort ? `Esforço: ${EFFORT_TEXT[exercise.effort as keyof typeof EFFORT_TEXT]}` : null,
    exercise.hadPain ? 'Sentiu dor' : null,
  ].filter(Boolean);
  return (
    <View className="gap-1 rounded-xl border border-border bg-surface p-4" testID={id}>
      <Text variant="heading" testID={`${id}-name`}>
        {exercise.exerciseNameSnapshot}
      </Text>
      {notes.length > 0 ? (
        <Text variant="caption" testID={`${id}-notes`}>
          {notes.join(' · ')}
        </Text>
      ) : null}
      {done.length === 0 && !exercise.skipped ? (
        <Text variant="muted">Nenhuma série feita.</Text>
      ) : null}
      {done.map((s, i) => {
        const values = formatSet(s, exercise.prescription.loadMode);
        return (
          <Text key={s.id} testID={`${id}-set-${i}`}>
            {s.isWarmup ? `Aquecimento: ${values}` : `Série ${numbers[i]}: ${values}`}
          </Text>
        );
      })}
      <Button
        label="Ver evolução"
        variant="ghost"
        accessibilityLabel={`Ver evolução de ${exercise.exerciseNameSnapshot}`}
        onPress={() => router.push(`/history-exercise/${exercise.exerciseId}`)}
        testID={`${id}-chart`}
      />
    </View>
  );
}

/**
 * O detalhe de uma sessão do histórico (decisões 139 e 148): nome e ambiente copiados na sessão,
 * o resumo quando foi concluída e cada exercício com as séries feitas. Exercício próprio ou
 * desativado depois continua com o nome da sessão (EXE-09).
 */
export function HistorySessionScreen({ sessionId }: { sessionId: string }) {
  const { repositories } = useLocalData();
  const detail = repositories.history.detail(sessionId);
  if (!detail || detail.session.status === 'in_progress') {
    return (
      <Screen>
        <ErrorState
          title="Treino não encontrado"
          description="Ele pode ter sido apagado em outro aparelho."
        />
        <Button label="Voltar" onPress={back} testID="detail-back" />
      </Screen>
    );
  }
  const { session, summary } = detail;
  const environment = environmentFromSnapshot(session.environmentSnapshot)?.name;
  return (
    <Screen scroll>
      <Text variant="title" testID="detail-workout">
        {session.workoutNameSnapshot}
      </Text>
      <Text variant="muted" testID="detail-when">
        {[formatDate(localDate(session.startedAt)), environment].filter(Boolean).join(' · ')}
      </Text>
      {session.status === 'abandoned' ? (
        <Text accessibilityRole="alert" testID="detail-abandoned">
          Treino descartado: não conta para a evolução.
        </Text>
      ) : null}
      {summary ? (
        <>
          <SummaryTotals summary={summary} testID="detail" />
          <SummaryRecords summary={summary} testID="detail" />
        </>
      ) : null}
      <Text variant="heading">Exercícios</Text>
      {session.exercises.map((e, i) => (
        <ExerciseBlock key={e.id} exercise={e} index={i} />
      ))}
      <Button label="Voltar" variant="secondary" onPress={back} testID="detail-back" />
    </Screen>
  );
}
