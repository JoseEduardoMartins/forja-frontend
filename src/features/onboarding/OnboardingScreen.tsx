import { Screen, Text } from '@/ui';

/** Esqueleto: o questionário inicial (uma pergunta por tela) chega na Fase 4. */
export function OnboardingScreen() {
  return (
    <Screen>
      <Text variant="title">Vamos começar</Text>
      <Text variant="muted">Algumas perguntas para montar o seu treino.</Text>
    </Screen>
  );
}
