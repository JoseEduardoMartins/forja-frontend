import { domainCatalog } from '../../../tests/builders/domain';
import { buildGeneratorInput } from '../../../tests/builders/generator';
import { generateWorkoutPlan } from '../generator/generate';
import { generationGate, manualPlanNotice } from './screening';

const pending = { needsClearance: true, clearanceConfirmedAt: null };
const cleared = { needsClearance: true, clearanceConfirmedAt: '2027-03-10T12:00:00.000Z' };
const clear = { needsClearance: false, clearanceConfirmedAt: null };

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
});
