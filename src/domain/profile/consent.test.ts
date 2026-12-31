import { CONSENT_VERSION, HEALTH_CONSENT_TEXT, isConsentCurrent } from './consent';

describe('consentimento dos dados de saúde', () => {
  it('USR-10: o consentimento tem versão (decisão 71)', () => {
    expect(CONSENT_VERSION).toBe('saude-v1');
  });

  it('USR-10: só o aceite da versão atual vale; sem aceite, não vale', () => {
    expect(isConsentCurrent(CONSENT_VERSION)).toBe(true);
    expect(isConsentCurrent('saude-v0')).toBe(false);
    expect(isConsentCurrent('')).toBe(false);
    expect(isConsentCurrent(null)).toBe(false);
    expect(isConsentCurrent(undefined)).toBe(false);
  });

  it('USR-03: o texto diz para que servem os dados e onde exportá-los ou excluí-los', () => {
    const text = HEALTH_CONSENT_TEXT.join(' ');
    expect(text).toContain('dados sensíveis');
    expect(text).toContain('exportar ou excluir');
    expect(text).toContain('Nada disso vai para registros de erro ou ferramentas de análise');
  });
});
