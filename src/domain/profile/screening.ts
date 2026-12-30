/** O que o gerador precisa da triagem de saúde mais recente. */
export type ScreeningStatus = { needsClearance: boolean; clearanceConfirmedAt: string | null };

export type GenerationGate =
  { allowed: true } | { allowed: false; reason: 'screening_missing' | 'clearance_required' };

export const MEDICAL_DISCLAIMER =
  'Este app não substitui avaliação médica nem acompanhamento de um profissional de educação física.';

export const CLEARANCE_MESSAGE =
  'Pela sua triagem, procure liberação de um médico antes de gerar um treino. Depois de liberado, confirme no app.';

/**
 * A geração automática exige triagem (USR-08) e, com algum "sim", a confirmação da liberação
 * profissional (USR-02). O plano manual continua permitido, com aviso (USR-06, decisão 10).
 */
export function generationGate(screening: ScreeningStatus | null): GenerationGate {
  if (!screening) return { allowed: false, reason: 'screening_missing' };
  if (screening.needsClearance && !screening.clearanceConfirmedAt) {
    return { allowed: false, reason: 'clearance_required' };
  }
  return { allowed: true };
}

/** Aviso do plano manual: sempre permitido; com liberação pendente, lembra de procurá-la. */
export function manualPlanNotice(screening: ScreeningStatus | null): string | null {
  return generationGate(screening).allowed ? null : CLEARANCE_MESSAGE;
}
