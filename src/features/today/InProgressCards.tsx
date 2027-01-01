import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import type { WorkoutSession } from '@/data/repositories/sessions';
import { useLocalData } from '@/features/sync/LocalDataProvider';
import { Button, Text } from '@/ui';

/** Ao reabrir com uma sessão em andamento, oferece continuar (EXE-15). */
export function InProgressCard({ session }: { session: WorkoutSession }) {
  return (
    <View className="gap-3 rounded-xl border border-border bg-surface p-4" testID="session-open">
      <Text variant="caption">Treino em andamento</Text>
      <Text variant="heading">{session.workoutNameSnapshot}</Text>
      <Button
        label="Continuar"
        onPress={() => router.push(`/session/${session.id}`)}
        testID="session-continue"
      />
    </View>
  );
}

/**
 * Duas ou mais sessões em andamento, vindas de aparelhos diferentes (EXE-16, decisão 111): a
 * pessoa conclui ou descarta até sobrar uma, que então pode continuar.
 */
export function SessionConflictCard({ sessions }: { sessions: WorkoutSession[] }) {
  const { repositories } = useLocalData();
  const [discarding, setDiscarding] = useState<string | null>(null);
  return (
    <View
      className="gap-3 rounded-xl border border-border bg-surface p-4"
      accessibilityRole="alert"
      testID="sessions-conflict"
    >
      <Text variant="heading">{`${sessions.length} treinos em andamento`}</Text>
      <Text>Eles começaram em aparelhos diferentes. Conclua ou descarte para continuar um só.</Text>
      {sessions.map((session) => {
        const sets =
          repositories.sessions.get(session.id)?.exercises.reduce((n, e) => n + e.sets.length, 0) ??
          0;
        const testID = `conflict-${session.id}`;
        return (
          <View key={session.id} className="gap-2 border-t border-border pt-3" testID={testID}>
            <Text className="font-semibold">{session.workoutNameSnapshot}</Text>
            <Text variant="caption">{sets === 1 ? '1 série feita' : `${sets} séries feitas`}</Text>
            {discarding === session.id ? (
              <>
                <Text testID={`${testID}-discard-question`}>
                  Descartar este treino? As séries ficam guardadas, mas ele não conta como feito.
                </Text>
                <Button
                  label="Descartar"
                  variant="danger"
                  onPress={() => {
                    repositories.sessions.abandon(session.id);
                    setDiscarding(null);
                  }}
                  testID={`${testID}-discard-confirm`}
                />
                <Button
                  label="Manter"
                  variant="ghost"
                  onPress={() => setDiscarding(null)}
                  testID={`${testID}-discard-cancel`}
                />
              </>
            ) : (
              <>
                <Button
                  label="Concluir"
                  variant="secondary"
                  onPress={() => repositories.sessions.finish(session.id)}
                  testID={`${testID}-finish`}
                />
                <Button
                  label="Descartar"
                  variant="ghost"
                  onPress={() => setDiscarding(session.id)}
                  testID={`${testID}-discard`}
                />
              </>
            )}
          </View>
        );
      })}
    </View>
  );
}
