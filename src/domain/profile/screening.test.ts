import { domainCatalog } from '../../../tests/builders/domain';
import { buildGeneratorInput } from '../../../tests/builders/generator';
import { generateWorkoutPlan } from '../generator/generate';
import { CONSENT_VERSION } from './consent';
import {
  generationGate,
  manualPlanNotice,
  needsClearanceFor,
  SCREENING_QUESTIONS,
  screeningAnswersSchema,
  type ScreeningAnswers,
} from './screening';

const consentVersion = CONSENT_VERSION;
const pending = { needsClearance: true, clearanceConfirmedAt: null, consentVersion };
const cleared = {
  needsClearance: true,
  clearanceConfirmedAt: '2027-03-10T12:00:00.000Z',
  consentVersion,
};
const clear = { needsClearance: false, clearanceConfirmedAt: null, consentVersion };
const allNo = Object.fromEntries(
  SCREENING_QUESTIONS.map((q) => [q.key, false]),
) as ScreeningAnswers;

describe('triagem de saúde', () => {
  it('USR-02: um "sim" na triagem bloqueia a geração automática', () => {
    expect(generationGate(pending)).toEqual({ allowed: false, reason: 'clearance_required' });
    const result = generateWorkoutPlan(
      buildGeneratorInput({ screening: pending }),
      domainCatalog,
      's',
    );
    expect(result).toMatchObject({ ok: false, reason: 'clearance_required' });
  });

  it('USR-02: a confirmação da liberação profissional libera a geração', () => {
    expect(generationGate(cleared)).toEqual({ allowed: true });
    expect(
      generateWorkoutPlan(buildGeneratorInput({ screening: cleared }), domainCatalog, 's').ok,
    ).toBe(true);
    expect(generationGate(clear)).toEqual({ allowed: true });
  });

  it('USR-08: sem triagem respondida, não há geração automática', () => {
    expect(generationGate(null)).toEqual({ allowed: false, reason: 'screening_missing' });
    expect(
      generateWorkoutPlan(buildGeneratorInput({ screening: null }), domainCatalog, 's'),
    ).toMatchObject({
      ok: false,
      reason: 'screening_missing',
    });
  });

  it('USR-06: com liberação pendente, o plano manual continua permitido, com aviso', () => {
    expect(manualPlanNotice(pending)).toBe(
      'Pela sua triagem, procure liberação de um médico antes de gerar um treino. Depois de liberado, confirme no app.',
    );
    expect(manualPlanNotice(cleared)).toBeNull();
    expect(manualPlanNotice(clear)).toBeNull();
  });

  it('USR-02: as seis perguntas da seção 9, nesta ordem', () => {
    expect(SCREENING_QUESTIONS.map((q) => q.key)).toEqual([
      'heart_condition',
      'chest_pain',
      'dizziness_or_fainting',
      'pregnancy_or_recent_postpartum',
      'recent_surgery_or_injury',
      'medical_advice_against_exercise',
    ]);
  });

  it('USR-02: todas "não" não pedem liberação', () => {
    expect(needsClearanceFor(allNo)).toBe(false);
  });

  it.each(SCREENING_QUESTIONS.map((q) => q.key))(
    'USR-02: só "sim" em %s já pede liberação',
    (key) => {
      expect(needsClearanceFor({ ...allNo, [key]: true })).toBe(true);
    },
  );

  it('USR-08: a triagem só vale com todas as perguntas respondidas e nenhuma a mais', () => {
    expect(screeningAnswersSchema.safeParse(allNo).success).toBe(true);
    const { chest_pain: _skipped, ...missing } = allNo;
    expect(screeningAnswersSchema.safeParse(missing).success).toBe(false);
    expect(screeningAnswersSchema.safeParse({ ...allNo, weight: false }).success).toBe(false);
    expect(screeningAnswersSchema.safeParse({ ...allNo, chest_pain: 'sim' }).success).toBe(false);
  });

  it('USR-10: triagem com aceite de outra versão bloqueia a geração até o novo aceite', () => {
    const old = { ...clear, consentVersion: 'saude-v0' };
    expect(generationGate(old)).toEqual({ allowed: false, reason: 'consent_outdated' });
    expect(
      generateWorkoutPlan(buildGeneratorInput({ screening: old }), domainCatalog, 's'),
    ).toMatchObject({
      ok: false,
      reason: 'consent_outdated',
      message:
        'O termo sobre os seus dados de saúde mudou. Leia e aceite de novo antes de gerar um treino.',
    });
    expect(manualPlanNotice(old)).not.toBeNull();
  });
});
