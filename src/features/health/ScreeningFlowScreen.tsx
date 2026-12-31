import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { CONSENT_VERSION, isConsentCurrent } from '@/domain/profile/consent';
import type { ScreeningAnswers } from '@/domain/profile/screening';
import { useLocalData } from '@/features/sync/LocalDataProvider';
import { Button, Screen, Text } from '@/ui';

import { ConsentContent } from './ConsentContent';
import { allAnswered, ScreeningQuestions } from './ScreeningQuestions';

/**
 * Responder ou refazer a triagem pelo Perfil ou por Hoje. Sem o aceite da versão atual, o termo
 * vem antes (USR-10); "Não aceito" volta sem gravar nada. Salvar cria um registro novo, e o
 * anterior fica no histórico (decisão 70).
 */
export function ScreeningFlowScreen() {
  const { repositories, now } = useLocalData();
  const latest = repositories.healthScreenings.latest();
  const [acceptedAt, setAcceptedAt] = useState<string | null>(() =>
    latest && isConsentCurrent(latest.consentVersion) ? latest.consentedAt : null,
  );
  const [answers, setAnswers] = useState<Partial<ScreeningAnswers>>({});
  const close = () => (router.canGoBack() ? router.back() : router.replace('/'));

  if (!acceptedAt) {
    return (
      <Screen scroll>
        <Text variant="title">Seus dados de saúde</Text>
        <ConsentContent />
        <View className="mt-auto gap-3 pt-4">
          <Button label="Aceito" onPress={() => setAcceptedAt(now())} />
          <Button label="Não aceito" variant="secondary" onPress={close} />
        </View>
      </Screen>
    );
  }

  const save = () => {
    if (!allAnswered(answers)) return;
    repositories.healthScreenings.record({
      answers,
      consent: { version: CONSENT_VERSION, acceptedAt },
    });
    close();
  };

  return (
    <Screen scroll>
      <Text variant="title">Triagem de saúde</Text>
      <ScreeningQuestions
        answers={answers}
        onChange={(key, value) => setAnswers((current) => ({ ...current, [key]: value }))}
      />
      <View className="mt-auto gap-3 pt-4">
        <Button label="Salvar triagem" onPress={save} disabled={!allAnswered(answers)} />
        <Button label="Cancelar" variant="secondary" onPress={close} />
      </View>
    </Screen>
  );
}
