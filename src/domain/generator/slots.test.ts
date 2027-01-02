import {
  buildEnvironment,
  buildExercise,
  domainCatalog,
  exerciseBySlug,
  item,
  templateEnvironment,
} from '../../../tests/builders/domain';
import { generatePlan, inEnvironment } from '../../../tests/builders/generator';
import { varyInFamily } from './generate';
import { fitsSimilar, fitsSlot } from './slots';

const byId = (id: string) => domainCatalog.exercises.find((e) => e.id === id)!;

describe('vagas', () => {
  it('GER-25: vaga de puxar na horizontal aceita puxar na vertical para costas antes de ser omitida', () => {
    const latPulldown = exerciseBySlug('lat-pulldown');
    const pike = exerciseBySlug('pike-push-up');
    const slot = { patterns: ['horizontal_pull' as const] };
    expect(fitsSlot(latPulldown, slot, domainCatalog)).toBe(false);
    expect(fitsSimilar(latPulldown, slot, domainCatalog)).toBe(true);
    expect(fitsSimilar(pike, slot, domainCatalog)).toBe(false);
  });

  it('GER-25: só com barra fixa, o dia Superior preenche a vaga de puxar na horizontal com outra puxada', () => {
    const plan = generatePlan({
      level: 'advanced',
      daysPerWeek: 4,
      sessionMinutes: 120,
      dayEnvironments: inEnvironment(buildEnvironment([item('pull-up-bar'), item('mat')])),
    });
    const upper = plan.days.find((d) => d.kind === 'upper')!;
    const patterns = upper.exercises.map((e) => byId(e.exerciseId).movementPattern);
    expect(patterns.filter((p) => p === 'vertical_pull')).toHaveLength(2);
    expect(patterns).not.toContain('horizontal_pull');
  });

  it('GER-16: sem alternativa, a vaga sai com aviso, sem erro, sem repetir no dia e sem relaxar o filtro', () => {
    const environment = templateEnvironment('body-only');
    const plan = generatePlan({ level: 'beginner', dayEnvironments: inEnvironment(environment) });
    const day = plan.days[0]!;
    const patterns = day.exercises.map((e) => byId(e.exerciseId).movementPattern);
    expect(patterns).not.toContain('horizontal_pull');
    expect(patterns).not.toContain('vertical_pull');
    expect(new Set(day.exercises.map((e) => e.exerciseId)).size).toBe(day.exercises.length);
    expect(plan.warnings).toContainEqual({
      code: 'slot_omitted',
      dayIndex: 0,
      message:
        'Sem exercício de puxar na horizontal ou puxar na vertical neste ambiente: a vaga ficou de fora.',
    });
  });

  it('GER-05: isolador do dia Inferior trabalha um músculo inferior; do Superior, um superior (decisão 49)', () => {
    const plan = generatePlan({ level: 'beginner', daysPerWeek: 4, sessionMinutes: 120 });
    const lowerSlugs = new Set(['glutes', 'quads', 'hamstrings', 'calves']);
    for (const day of plan.days) {
      for (const e of day.exercises.filter((x) => x.role === 'isolation')) {
        const primaries = byId(e.exerciseId)
          .muscles.filter((m) => m.role === 'primary')
          .map((m) => domainCatalog.muscleGroups.find((g) => g.id === m.muscleGroupId)!.slug);
        expect(primaries.some((m) => lowerSlugs.has(m))).toBe(day.kind === 'lower');
      }
    }
  });
});

describe('variação na família', () => {
  const family = 'f0000000-0000-4000-8000-000000000001';
  const level = (n: number) => buildExercise({ familyId: family, familyLevel: n });
  const [l1, l2, l3, l4] = [level(1), level(2), level(3), level(4)];
  const all = [l1, l2, l3, l4];

  it('GER-30: exercício já usado na semana dá lugar a outro da família, do nível mais próximo', () => {
    expect(varyInFamily(l2, all, new Set([l2.id]))).toBe(l1);
    expect(varyInFamily(l2, all, new Set([l2.id, l1.id]))).toBe(l3);
  });

  it('GER-30: sem outro da família livre, repete em outro dia; sem uso na semana, fica o sorteado', () => {
    expect(varyInFamily(l2, all, new Set(all.map((e) => e.id)))).toBe(l2);
    expect(varyInFamily(l2, all, new Set())).toBe(l2);
    const loose = buildExercise();
    expect(varyInFamily(loose, [loose, l1], new Set([loose.id]))).toBe(loose);
  });
});
