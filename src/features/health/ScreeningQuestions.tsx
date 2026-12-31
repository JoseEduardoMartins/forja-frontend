import { View } from 'react-native';

import {
  MEDICAL_DISCLAIMER,
  SCREENING_QUESTIONS,
  type ScreeningAnswers,
  type ScreeningQuestionKey,
} from '@/domain/profile/screening';
import { SingleChoice, Text } from '@/ui';

const YES_NO = [
  { value: 'yes', label: 'Sim' },
  { value: 'no', label: 'Não' },
] as const;

/** As seis perguntas, cada uma com Sim e Não, e o aviso médico no topo (USR-07). */
export function ScreeningQuestions({
  answers,
  onChange,
}: {
  answers: Partial<ScreeningAnswers>;
  onChange(key: ScreeningQuestionKey, value: boolean): void;
}) {
  return (
    <View className="gap-5">
      <Text accessibilityRole="text" className="font-semibold" testID="medical-disclaimer">
        {MEDICAL_DISCLAIMER}
      </Text>
      {SCREENING_QUESTIONS.map((question) => {
        const value = answers[question.key];
        return (
          <SingleChoice
            key={question.key}
            label={question.text}
            options={YES_NO}
            value={value === undefined ? undefined : value ? 'yes' : 'no'}
            onChange={(v) => onChange(question.key, v === 'yes')}
            testID={`screening-${question.key}`}
          />
        );
      })}
    </View>
  );
}

/** Todas as perguntas respondidas? */
export function allAnswered(answers: Partial<ScreeningAnswers>): answers is ScreeningAnswers {
  return SCREENING_QUESTIONS.every((q) => answers[q.key] !== undefined);
}
