import {
  ONBOARDING_DRAFT_KEY,
  createOnboardingDraftStore,
} from '../../src/data/repositories/onboarding-draft';
import { localMeta } from '../../src/data/local/schema';
import { pendingItems } from '../../src/data/sync/outbox';
import { EMPTY_DRAFT } from '../../src/domain/onboarding/steps';
import { buildLocalContext } from '../builders/local-context';

describe('rascunho do questionário', () => {
  it('ONB-02: sem rascunho, começa do primeiro passo', () => {
    const { db } = buildLocalContext();
    expect(createOnboardingDraftStore(db).get()).toEqual(EMPTY_DRAFT);
  });

  it('ONB-02: guarda o passo e as respostas, e reabrir retoma de onde parou (decisão 66)', () => {
    const { db } = buildLocalContext();
    const draft = {
      step: 'days' as const,
      answers: {
        name: 'Ana',
        heightCm: 165,
        goal: 'strength' as const,
        level: 'beginner' as const,
      },
    };
    createOnboardingDraftStore(db).save(draft);
    expect(createOnboardingDraftStore(db).get()).toEqual(draft);
  });

  it('ONB-02: o rascunho fica só no aparelho, sem ir para a fila de sincronização', () => {
    const { db } = buildLocalContext();
    createOnboardingDraftStore(db).save({ step: 'goal', answers: { name: 'Ana' } });
    expect(pendingItems(db)).toEqual([]);
  });

  it('ONB-02: limpar apaga o rascunho; rascunho ilegível recomeça do zero', () => {
    const { db } = buildLocalContext();
    const store = createOnboardingDraftStore(db);
    store.save({ step: 'goal', answers: { name: 'Ana' } });
    store.clear();
    expect(store.get()).toEqual(EMPTY_DRAFT);
    db.insert(localMeta).values({ key: ONBOARDING_DRAFT_KEY, value: '{quebrado' }).run();
    expect(store.get()).toEqual(EMPTY_DRAFT);
    store.save({ step: 'goal', answers: {} });
    db.update(localMeta)
      .set({ value: JSON.stringify({ step: 'x', answers: {} }) })
      .run();
    expect(store.get()).toEqual(EMPTY_DRAFT);
  });
});
