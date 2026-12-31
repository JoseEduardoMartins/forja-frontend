import { createHealthScreeningsRepository } from '../../src/data/repositories/health-screenings';
import { pendingItems } from '../../src/data/sync/outbox';
import { CONSENT_VERSION } from '../../src/domain/profile/consent';
import {
  generationGate,
  SCREENING_QUESTIONS,
  type ScreeningAnswers,
} from '../../src/domain/profile/screening';
import { buildLocalContext } from '../builders/local-context';

const allNo = Object.fromEntries(
  SCREENING_QUESTIONS.map((q) => [q.key, false]),
) as ScreeningAnswers;
const consent = { version: CONSENT_VERSION, acceptedAt: '2027-03-10T11:59:00.000Z' };

describe('triagem de saúde no aparelho', () => {
  it('USR-03: sem o aceite da versão atual, nada de saúde é gravado nem vai para a fila', () => {
    const { ctx, db, writes } = buildLocalContext();
    const repo = createHealthScreeningsRepository(ctx);
    expect(() =>
      repo.record({
        answers: allNo,
        consent: { version: 'saude-v0', acceptedAt: consent.acceptedAt },
      }),
    ).toThrow('versão que não é a atual');
    expect(() =>
      repo.record({ answers: allNo, consent: { version: CONSENT_VERSION, acceptedAt: 'ontem' } }),
    ).toThrow();
    expect(repo.latest()).toBeNull();
    expect(pendingItems(db)).toEqual([]);
    expect(writes.count).toBe(0);
  });

  it('USR-03: com aceite, grava as respostas, a versão e a data do aceite, e vai para a fila', () => {
    const { ctx, db } = buildLocalContext();
    const row = createHealthScreeningsRepository(ctx).record({ answers: allNo, consent });
    expect(row).toMatchObject({
      answers: allNo,
      needsClearance: false,
      clearanceConfirmedAt: null,
      consentVersion: 'saude-v1',
      consentedAt: consent.acceptedAt,
    });
    expect(pendingItems(db).map((i) => [i.tableName, i.payload.consent_version])).toEqual([
      ['health_screenings', 'saude-v1'],
    ]);
  });

  it('USR-08: triagem com pergunta sem resposta é recusada', () => {
    const { ctx } = buildLocalContext();
    const { heart_condition: _skipped, ...missing } = allNo;
    expect(() =>
      createHealthScreeningsRepository(ctx).record({
        answers: missing as ScreeningAnswers,
        consent,
      }),
    ).toThrow();
  });

  it('USR-02: um "sim" bloqueia a geração até "Já tenho liberação" (decisão 70)', () => {
    const { ctx } = buildLocalContext();
    const repo = createHealthScreeningsRepository(ctx);
    expect(repo.status()).toBeNull();
    expect(generationGate(repo.status())).toEqual({ allowed: false, reason: 'screening_missing' });
    repo.record({ answers: { ...allNo, chest_pain: true }, consent });
    expect(generationGate(repo.status())).toEqual({ allowed: false, reason: 'clearance_required' });
    const confirmed = repo.confirmClearance();
    expect(confirmed.clearanceConfirmedAt).not.toBeNull();
    expect(generationGate(repo.status())).toEqual({ allowed: true });
    expect(repo.confirmClearance()).toEqual(confirmed);
  });

  it('USR-02: sem "sim", não há liberação a confirmar (como o CHECK do Postgres)', () => {
    const { ctx, db } = buildLocalContext();
    const repo = createHealthScreeningsRepository(ctx);
    expect(() => repo.confirmClearance()).toThrow('não pede liberação');
    repo.record({ answers: allNo, consent });
    expect(() => repo.confirmClearance()).toThrow('não pede liberação');
    expect(pendingItems(db)).toHaveLength(1);
  });

  it('USR-02: refazer a triagem cria um registro novo; o mais recente vale e o anterior fica', () => {
    const { ctx } = buildLocalContext();
    const repo = createHealthScreeningsRepository(ctx);
    const first = repo.record({ answers: { ...allNo, dizziness_or_fainting: true }, consent });
    repo.confirmClearance();
    const second = repo.record({ answers: { ...allNo, recent_surgery_or_injury: true }, consent });
    expect(repo.list().map((s) => s.id)).toEqual([second.id, first.id]);
    expect(generationGate(repo.status())).toEqual({ allowed: false, reason: 'clearance_required' });
  });
});
