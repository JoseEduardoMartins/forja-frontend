import { domainCatalog, exerciseBySlug, templateEnvironment } from '../../../tests/builders/domain';
import { eligibleExercises } from './filter';

const gym = templateEnvironment('full-gym');
const base = { level: 'advanced' as const, limitations: [], blockedExerciseIds: [] };
const ids = (list: { id: string }[]) => list.map((e) => e.id);

describe('filtro obrigatório', () => {
  it('GER-02: exercício com contraindicação para uma limitação declarada sai do sorteio (decisão 45)', () => {
    const squat = exerciseBySlug('barbell-back-squat'); // contraindicado para joelho e lombar
    expect(ids(eligibleExercises(domainCatalog, gym, base))).toContain(squat.id);
    const knee = eligibleExercises(domainCatalog, gym, { ...base, limitations: ['knee'] });
    expect(ids(knee)).not.toContain(squat.id);
    expect(knee.every((e) => !e.contraindications.includes('knee'))).toBe(true);
    expect(knee.length).toBeGreaterThan(0);
  });

  it('GER-02: iniciante só recebe dificuldade 1; intermediário até 2; avançado até 3 (decisão 39)', () => {
    for (const [level, max] of [
      ['beginner', 1],
      ['intermediate', 2],
      ['advanced', 3],
    ] as const) {
      const pool = eligibleExercises(domainCatalog, gym, { ...base, level });
      expect(Math.max(...pool.map((e) => e.difficulty))).toBe(max);
    }
  });

  it('GER-02: exercício bloqueado pelo usuário nunca entra', () => {
    const pushUp = exerciseBySlug('push-up');
    expect(
      ids(eligibleExercises(domainCatalog, gym, { ...base, blockedExerciseIds: [pushUp.id] })),
    ).not.toContain(pushUp.id);
  });
});
