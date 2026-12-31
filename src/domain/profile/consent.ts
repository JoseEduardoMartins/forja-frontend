/**
 * Consentimento específico e versionado para os dados de saúde (seção 9; decisão 71). Mudar o
 * texto exige uma versão nova: quem aceitou a anterior aceita de novo antes de gerar (USR-10).
 */
export const CONSENT_VERSION = 'saude-v1';

export const HEALTH_CONSENT_TITLE = 'Seus dados de saúde';

export const HEALTH_CONSENT_TEXT = [
  'As respostas da triagem de saúde são dados sensíveis. Elas servem só para decidir se o app pode montar um treino para você agora ou se é melhor procurar liberação profissional antes.',
  'Guardamos só as respostas e a data do aceite, neste aparelho e na sua conta. Nada disso vai para registros de erro ou ferramentas de análise.',
  'Você pode exportar ou excluir esses dados no Perfil quando quiser.',
] as const;

/** Aceite gravado junto da triagem. */
export type Consent = { version: string; acceptedAt: string };

/** O aceite gravado é da versão atual do app? Sem aceite, não. */
export function isConsentCurrent(version: string | null | undefined): boolean {
  return version === CONSENT_VERSION;
}
