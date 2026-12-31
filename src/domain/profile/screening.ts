import { z } from 'zod';

import { isConsentCurrent } from './consent';

/** O que o gerador precisa da triagem de saúde mais recente. */
export type ScreeningStatus = {
  needsClearance: boolean;
  clearanceConfirmedAt: string | null;
  /** Versão do consentimento aceito com a triagem (decisão 71). */
  consentVersion: string;
};

export type GateReason = 'screening_missing' | 'consent_outdated' | 'clearance_required';

export type GenerationGate = { allowed: true } | { allowed: false; reason: GateReason };

/** As seis perguntas da triagem (seção 9), na ordem das telas. */
export const SCREENING_QUESTIONS = [
  { key: 'heart_condition', text: 'Algum médico já disse que você tem um problema no coração?' },
  { key: 'chest_pain', text: 'Você sente dor no peito, em repouso ou ao fazer esforço?' },
  { key: 'dizziness_or_fainting', text: 'Você costuma ter tontura ou já desmaiou?' },
  {
    key: 'pregnancy_or_recent_postpartum',
    text: 'Você está grávida ou teve um bebê nos últimos meses?',
  },
  {
    key: 'recent_surgery_or_injury',
    text: 'Você fez uma cirurgia ou teve uma lesão recentemente?',
  },
  {
    key: 'medical_advice_against_exercise',
    text: 'Algum médico orientou você a evitar exercícios?',
  },
] as const;

export type ScreeningQuestionKey = (typeof SCREENING_QUESTIONS)[number]['key'];

/** Todas as perguntas respondidas com sim ou não; nenhuma chave a mais. */
export const screeningAnswersSchema = z
  .object(
    Object.fromEntries(SCREENING_QUESTIONS.map((q) => [q.key, z.boolean()])) as Record<
      ScreeningQuestionKey,
      z.ZodBoolean
    >,
  )
  .strict();

export type ScreeningAnswers = Record<ScreeningQuestionKey, boolean>;

/** Qualquer "sim" pede liberação profissional antes da geração automática (USR-02). */
export function needsClearanceFor(answers: ScreeningAnswers): boolean {
  return SCREENING_QUESTIONS.some((q) => answers[q.key]);
}

export const MEDICAL_DISCLAIMER =
  'Este app não substitui avaliação médica nem acompanhamento de um profissional de educação física.';

export const CLEARANCE_MESSAGE =
  'Pela sua triagem, procure liberação de um médico antes de gerar um treino. Depois de liberado, confirme no app.';

export const GATE_MESSAGES: Record<GateReason, string> = {
  screening_missing: 'Responda à triagem de saúde antes de gerar um treino.',
  consent_outdated:
    'O termo sobre os seus dados de saúde mudou. Leia e aceite de novo antes de gerar um treino.',
  clearance_required: CLEARANCE_MESSAGE,
};

/**
 * A geração automática exige triagem (USR-08) e, com algum "sim", a confirmação da liberação
 * profissional (USR-02). O plano manual continua permitido, com aviso (USR-06, decisão 10).
 */
export function generationGate(screening: ScreeningStatus | null): GenerationGate {
  if (!screening) return { allowed: false, reason: 'screening_missing' };
  if (!isConsentCurrent(screening.consentVersion)) {
    return { allowed: false, reason: 'consent_outdated' };
  }
  if (screening.needsClearance && !screening.clearanceConfirmedAt) {
    return { allowed: false, reason: 'clearance_required' };
  }
  return { allowed: true };
}

/** Aviso do plano manual: sempre permitido; com liberação pendente, lembra de procurá-la. */
export function manualPlanNotice(screening: ScreeningStatus | null): string | null {
  return generationGate(screening).allowed ? null : CLEARANCE_MESSAGE;
}
