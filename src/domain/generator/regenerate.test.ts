import {
  buildPrescription,
  exerciseBySlug,
  templateEnvironment,
} from '../../../tests/builders/domain';
import { generatePlan, inEnvironment } from '../../../tests/builders/generator';
import { lockedExercises } from './generate';
import type { GeneratedPlan } from './types';

const lockFirst = (plan: GeneratedPlan, sets: number): GeneratedPlan => {
  const days = plan.days.map((d, i) =>
    i === 0
      ? {
          ...d,
          exercises: d.exercises.map((e, j) =>
            j === 0 ? { ...e, isLocked: true, prescription: { ...e.prescription, sets } } : e,
          ),
        }
      : d,
  );
  return { ...plan, days };
};

describe('gerar de novo com exercícios travados', () => {
  const first = lockFirst(generatePlan({ daysPerWeek: 3 }, 'primeira'), 5);
  const locked = lockedExercises(first);
  const lockedId = locked[0]!.exerciseId;

  it('GER-15: o exercício travado fica no mesmo dia, com a prescrição escolhida, com outra semente', () => {
    const again = generatePlan({ daysPerWeek: 3, locked }, 'segunda');
    const kept = again.days[0]!.exercises.find((e) => e.exerciseId === lockedId);
    expect(kept).toMatchObject({ isLocked: true, prescription: { sets: 5 } });
    expect(again.days[0]!.exercises.filter((e) => e.exerciseId === lockedId)).toHaveLength(1);
  });

  it('GER-15: travado que deixou de passar no filtro sai do treino, com aviso', () => {
    const blocked = generatePlan(
      { daysPerWeek: 3, locked, blockedExerciseIds: [lockedId] },
      'segunda',
    );
    expect(blocked.days[0]!.exercises.map((e) => e.exerciseId)).not.toContain(lockedId);
    expect(blocked.warnings).toContainEqual(
      expect.objectContaining({ code: 'locked_unavailable', dayIndex: 0, exerciseId: lockedId }),
    );
  });

  it('GER-15: travado que pede equipamento ausente no novo ambiente também sai', () => {
    const chestPress = exerciseBySlug('machine-chest-press');
    const machine = [{ dayIndex: 0, exerciseId: chestPress.id, prescription: buildPrescription() }];
    const atGym = generatePlan({ daysPerWeek: 3, locked: machine }, 'x');
    expect(atGym.days[0]!.exercises).toContainEqual(
      expect.objectContaining({ exerciseId: chestPress.id, isLocked: true }),
    );
    const atHome = generatePlan(
      {
        daysPerWeek: 3,
        locked: machine,
        dayEnvironments: inEnvironment(templateEnvironment('body-only')),
      },
      'x',
    );
    expect(atHome.days[0]!.exercises.map((e) => e.exerciseId)).not.toContain(chestPress.id);
    expect(atHome.warnings.map((w) => w.code)).toContain('locked_unavailable');
  });

  it('GER-26: "gerar outro" com nova semente muda o plano e guarda a nova semente', () => {
    const a = generatePlan({ daysPerWeek: 3 }, 'semente-a');
    const b = generatePlan({ daysPerWeek: 3 }, 'semente-b');
    expect(b.seed).toBe('semente-b');
    expect(b.days.map((d) => d.exercises.map((e) => e.exerciseId))).not.toEqual(
      a.days.map((d) => d.exercises.map((e) => e.exerciseId)),
    );
  });
});
