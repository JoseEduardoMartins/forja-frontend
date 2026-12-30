import { domainCatalog, templateEnvironment } from '../../../tests/builders/domain';
import { generatePlan, inEnvironment } from '../../../tests/builders/generator';
import type { DayKind, DaysPerWeek } from './config';
import { eligibleExercises } from './filter';
import { fillableSlots } from './slots';
import { baseSplit } from './split';

const sorted = (kinds: DayKind[]) => [...kinds].sort();
const UL: DayKind[] = ['upper', 'lower'];
const PPL: DayKind[] = ['push', 'pull', 'legs'];
const FB: DayKind = 'full_body';

describe('divisão semanal', () => {
  it.each([1, 2, 3, 4, 5, 6] as const)(
    'GER-04: %i dia(s) por semana geram o mesmo número de treinos',
    (days) => {
      expect(generatePlan({ daysPerWeek: days }).days).toHaveLength(days);
    },
  );

  // Tabela 6.1 inteira; a ordem dos dias é escolha do app, então só os tipos são comparados.
  it.each<[string, 'beginner' | 'intermediate' | 'advanced', DaysPerWeek, DayKind[]]>([
    ['1–2 dias, iniciante', 'beginner', 1, [FB]],
    ['1–2 dias, iniciante', 'beginner', 2, [FB, FB]],
    ['3 dias, iniciante', 'beginner', 3, [FB, FB, FB]],
    ['4 dias, iniciante', 'beginner', 4, [...UL, ...UL]],
    ['5 dias, iniciante', 'beginner', 5, [...UL, ...UL, 'full_body_light']],
    ['6 dias, iniciante', 'beginner', 6, [...UL, ...UL, 'cardio_mobility', 'cardio_mobility']],
    ['1–2 dias, intermediário', 'intermediate', 1, [FB]],
    ['1–2 dias, avançado', 'advanced', 2, [FB, FB]],
    ['3 dias, intermediário', 'intermediate', 3, PPL],
    ['4 dias, avançado', 'advanced', 4, [...UL, ...UL]],
    ['5 dias, intermediário', 'intermediate', 5, [...UL, ...PPL]],
    ['6 dias, avançado', 'advanced', 6, [...PPL, ...PPL]],
  ])('GER-05: %s (%s, %i)', (_title, level, days, expected) => {
    expect(sorted(baseSplit(level, days))).toEqual(sorted(expected));
  });

  it('GER-05: 3 dias para iniciante na academia geram corpo inteiro nos três', () => {
    const plan = generatePlan({ level: 'beginner', daysPerWeek: 3 });
    expect(plan.days.map((d) => d.kind)).toEqual([FB, FB, FB]);
    expect(plan.days.map((d) => d.name)).toEqual([
      'Treino A – Corpo inteiro',
      'Treino B – Corpo inteiro',
      'Treino C – Corpo inteiro',
    ]);
  });

  it('GER-06: sem como preencher 4 vagas de puxar, Empurrar/Puxar/Pernas vira corpo inteiro', () => {
    const environment = templateEnvironment('body-only');
    const pool = eligibleExercises(domainCatalog, environment, {
      level: 'intermediate',
      limitations: [],
      blockedExerciseIds: [],
    });
    expect(fillableSlots('pull', pool, domainCatalog)).toBeLessThan(4);
    const plan = generatePlan({ daysPerWeek: 3, dayEnvironments: inEnvironment(environment) });
    expect(plan.days.map((d) => d.kind)).toEqual([FB, FB, FB]);
    expect(plan.warnings.map((w) => w.code)).toContain('split_fallback');
  });

  it('GER-06: com opções na academia parcial, a divisão da tabela é mantida e não há aviso', () => {
    const plan = generatePlan({ daysPerWeek: 3 });
    expect(plan.days.map((d) => d.kind)).toEqual(PPL);
    expect(plan.warnings.map((w) => w.code)).not.toContain('split_fallback');
  });

  it('GER-06: um dia inviável no ambiente dele leva o plano inteiro para corpo inteiro', () => {
    const plan = generatePlan({
      daysPerWeek: 3,
      dayEnvironments: [
        { id: 'academia', environment: templateEnvironment('partial-gym') },
        { id: 'casa', environment: templateEnvironment('body-only') },
      ],
    });
    expect(plan.days.map((d) => d.kind)).toEqual([FB, FB, FB]);
  });

  it('GER-23: no emagrecimento, todo dia termina com uma vaga de cardio só de tempo', () => {
    const plan = generatePlan({ goal: 'weight_loss', sessionMinutes: 120, daysPerWeek: 4 });
    for (const day of plan.days) {
      const last = day.exercises.at(-1)!;
      const exercise = domainCatalog.exercises.find((e) => e.id === last.exerciseId)!;
      expect(last.role).toBe('cardio');
      expect(exercise).toMatchObject({
        movementPattern: 'cardio',
        tracksReps: false,
        tracksTime: true,
      });
    }
  });

  it('GER-23: sem emagrecimento, não há vaga extra de cardio', () => {
    const plan = generatePlan({ goal: 'hypertrophy', sessionMinutes: 120, daysPerWeek: 4 });
    expect(plan.days.flatMap((d) => d.exercises).some((e) => e.role === 'cardio')).toBe(false);
  });
});
