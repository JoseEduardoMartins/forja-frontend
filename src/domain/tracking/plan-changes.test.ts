import * as fc from 'fast-check';

import { buildPrescription } from '../../../tests/builders/domain';
import { propertyRuns } from '../../../tests/support/property-runs';
import type { Prescription } from '../types';
import {
  describeBlocked,
  describePlanChange,
  planChanges,
  type PlanItem,
  type SessionItem,
} from './plan-changes';
import { SESSION_ORIGINS } from './snapshot';

const SQUAT = 'squat';
const PUSH_UP = 'push-up';
const LUNGE = 'lunge';
const PLANK = 'plank';

const plan: PlanItem[] = [
  {
    id: 'we-1',
    exerciseId: SQUAT,
    prescription: buildPrescription({ loadKg: 40, loadMode: 'total' }),
  },
  { id: 'we-2', exerciseId: PUSH_UP, prescription: buildPrescription({ sets: 2 }) },
];

const fromPlan = (row: PlanItem, overrides: Partial<SessionItem> = {}): SessionItem => ({
  id: `se-${row.id}`,
  exerciseId: row.exerciseId,
  workoutExerciseId: row.id,
  origin: 'plan',
  skipped: false,
  prescription: row.prescription,
  ...overrides,
});

const everywhere = () => true;
const names: Record<string, string> = {
  [SQUAT]: 'Agachamento',
  [PUSH_UP]: 'Flexão',
  [LUNGE]: 'Afundo',
  [PLANK]: 'Prancha',
};
const nameOf = (id: string) => names[id] ?? id;

describe('o que vai para o treino ao concluir (decisão 118)', () => {
  it('EXE-08: sessão igual ao plano não tem mudança', () => {
    expect(
      planChanges(
        plan.map((r) => fromPlan(r)),
        plan,
        everywhere,
      ),
    ).toEqual({
      changes: [],
      blocked: [],
    });
  });

  it.each<[string, Partial<Prescription>, string[]]>([
    ['séries', { sets: 4 }, ['sets']],
    ['repetições', { reps: { min: 6, max: 10 } }, ['reps']],
    ['carga', { loadKg: 45 }, ['load']],
    ['descanso', { restSeconds: 120 }, ['rest']],
    ['séries e carga', { sets: 4, loadKg: 45 }, ['sets', 'load']],
  ])('EXE-08: %s mudados na sessão vão, com os campos que mudaram', (_, change, fields) => {
    const squat = plan[0]!;
    const session = [fromPlan(squat, { prescription: { ...squat.prescription, ...change } })];
    expect(planChanges(session, plan, everywhere).changes).toEqual([
      {
        kind: 'prescription',
        sessionExerciseId: 'se-we-1',
        workoutExerciseId: 'we-1',
        exerciseId: SQUAT,
        prescription: { ...squat.prescription, ...change },
        fields,
      },
    ]);
  });

  it('EXE-08: tempo mudado num exercício de tempo vai', () => {
    const wallSit: PlanItem = {
      id: 'we-3',
      exerciseId: PLANK,
      prescription: buildPrescription({ reps: null, seconds: { min: 30, max: 45 } }),
    };
    const session = [
      fromPlan(wallSit, {
        prescription: { ...wallSit.prescription, seconds: { min: 40, max: 60 } },
      }),
    ];
    expect(planChanges(session, [wallSit], everywhere).changes[0]).toMatchObject({
      kind: 'prescription',
      fields: ['time'],
    });
  });

  it('EXE-08: troca feita na sessão vai para o mesmo lugar do treino', () => {
    const session = [
      fromPlan(plan[0]!, {
        exerciseId: LUNGE,
        origin: 'swapped',
        prescription: buildPrescription({ sets: 3 }),
      }),
      fromPlan(plan[1]!),
    ];
    expect(planChanges(session, plan, everywhere).changes).toEqual([
      {
        kind: 'swap',
        sessionExerciseId: 'se-we-1',
        workoutExerciseId: 'we-1',
        fromExerciseId: SQUAT,
        exerciseId: LUNGE,
        prescription: buildPrescription({ sets: 3 }),
      },
    ]);
  });

  it('EXE-08: exercício adicionado na sessão vai para o fim do treino', () => {
    const added: SessionItem = {
      id: 'se-added',
      exerciseId: PLANK,
      workoutExerciseId: null,
      origin: 'added',
      skipped: false,
      prescription: buildPrescription({ sets: 2 }),
    };
    const session = [...plan.map((r) => fromPlan(r)), added];
    expect(planChanges(session, plan, everywhere).changes).toEqual([
      {
        kind: 'add',
        sessionExerciseId: 'se-added',
        exerciseId: PLANK,
        prescription: buildPrescription({ sets: 2 }),
      },
    ]);
  });

  it('EXE-08: exercício pulado não vai, nem com a prescrição ou a troca mudadas', () => {
    const session = [
      fromPlan(plan[0]!, { skipped: true, prescription: { ...plan[0]!.prescription, sets: 5 } }),
      fromPlan(plan[1]!, { skipped: true, exerciseId: LUNGE, origin: 'swapped' }),
      {
        id: 'se-added',
        exerciseId: PLANK,
        workoutExerciseId: null,
        origin: 'added' as const,
        skipped: true,
        prescription: buildPrescription(),
      },
    ];
    expect(planChanges(session, plan, everywhere)).toEqual({ changes: [], blocked: [] });
  });

  it('EXE-06: o que veio de "Treinar em outro lugar hoje" não vai, nem mudado na sessão', () => {
    const session = [
      fromPlan(plan[0]!, {
        origin: 'adapted',
        exerciseId: LUNGE,
        prescription: buildPrescription({ sets: 4 }),
      }),
      fromPlan(plan[1]!, {
        origin: 'adapted',
        prescription: { ...plan[1]!.prescription, sets: 3 },
      }),
    ];
    expect(planChanges(session, plan, everywhere)).toEqual({ changes: [], blocked: [] });
  });

  it('EXE-08: troca de um exercício adaptado vai, como troca feita na sessão', () => {
    const session = [fromPlan(plan[0]!, { origin: 'swapped', exerciseId: LUNGE })];
    expect(planChanges(session, plan, everywhere).changes[0]).toMatchObject({
      kind: 'swap',
      exerciseId: LUNGE,
    });
  });

  it('EXE-08: troca ou exercício adicionado que não dá para fazer no ambiente do treino fica fora', () => {
    const session = [
      fromPlan(plan[0]!, { origin: 'swapped', exerciseId: LUNGE }),
      {
        id: 'se-added',
        exerciseId: PLANK,
        workoutExerciseId: null,
        origin: 'added' as const,
        skipped: false,
        prescription: buildPrescription(),
      },
    ];
    expect(planChanges(session, plan, () => false)).toEqual({
      changes: [],
      blocked: [
        { sessionExerciseId: 'se-we-1', exerciseId: LUNGE, kind: 'swap' },
        { sessionExerciseId: 'se-added', exerciseId: PLANK, kind: 'add' },
      ],
    });
  });

  it('EXE-08: mudança de prescrição não depende do ambiente', () => {
    const session = [fromPlan(plan[0]!, { prescription: { ...plan[0]!.prescription, sets: 4 } })];
    expect(planChanges(session, plan, () => false).changes).toHaveLength(1);
  });

  it('EXE-08: treino que saiu do plano ativo não recebe nada', () => {
    const session = [fromPlan(plan[0]!, { prescription: { ...plan[0]!.prescription, sets: 4 } })];
    expect(planChanges(session, null, everywhere)).toEqual({ changes: [], blocked: [] });
  });

  it('EXE-08: exercício que saiu do treino durante a sessão não volta', () => {
    const session = [
      fromPlan(plan[0]!, { prescription: { ...plan[0]!.prescription, sets: 4 } }),
      fromPlan(plan[1]!, { origin: 'swapped', exerciseId: LUNGE }),
    ];
    expect(planChanges(session, [], everywhere)).toEqual({ changes: [], blocked: [] });
  });

  it('EXE-08: exercício trocado no plano durante a sessão fica como está no plano', () => {
    const changedPlan = [{ ...plan[0]!, exerciseId: LUNGE }];
    const session = [fromPlan(plan[0]!, { prescription: { ...plan[0]!.prescription, sets: 4 } })];
    expect(planChanges(session, changedPlan, everywhere).changes).toEqual([]);
  });

  it('EXE-08: controles mudados no plano durante a sessão não são desfeitos', () => {
    const changedPlan = [
      { ...plan[0]!, prescription: { ...plan[0]!.prescription, loadKg: null, loadMode: null } },
    ];
    const session = [fromPlan(plan[0]!, { prescription: { ...plan[0]!.prescription, sets: 4 } })];
    expect(planChanges(session, changedPlan, everywhere).changes).toEqual([]);
  });

  it('EXE-08: troca para o exercício que o plano já tem vira só a mudança de prescrição', () => {
    const session = [
      fromPlan(plan[0]!, {
        origin: 'swapped',
        prescription: { ...plan[0]!.prescription, sets: 4 },
      }),
    ];
    expect(planChanges(session, plan, () => false).changes[0]).toMatchObject({
      kind: 'prescription',
      fields: ['sets'],
    });
  });
});

describe('textos da confirmação', () => {
  it('EXE-08: cada mudança em uma frase', () => {
    const changed = buildPrescription({ sets: 4, loadKg: 45, loadMode: 'total', restSeconds: 90 });
    expect(
      describePlanChange(
        {
          kind: 'prescription',
          sessionExerciseId: 's',
          workoutExerciseId: 'w',
          exerciseId: SQUAT,
          prescription: changed,
          fields: ['sets', 'load', 'rest'],
        },
        nameOf,
      ),
    ).toBe('Agachamento: séries, carga e descanso (4 × 8–12, 45 kg, descanso de 1 min 30 s)');
    expect(
      describePlanChange(
        {
          kind: 'swap',
          sessionExerciseId: 's',
          workoutExerciseId: 'w',
          fromExerciseId: SQUAT,
          exerciseId: LUNGE,
          prescription: buildPrescription({ restSeconds: 60 }),
        },
        nameOf,
      ),
    ).toBe('Trocar Agachamento por Afundo (3 × 8–12, descanso de 1 min)');
    expect(
      describePlanChange(
        {
          kind: 'add',
          sessionExerciseId: 's',
          exerciseId: PLANK,
          prescription: buildPrescription({ sets: 2, restSeconds: 45 }),
        },
        nameOf,
      ),
    ).toBe('Adicionar Prancha (2 × 8–12, descanso de 45 s)');
  });

  it('EXE-08: o que fica fora diz onde não dá para fazer', () => {
    const blocked = { sessionExerciseId: 's', exerciseId: LUNGE, kind: 'add' as const };
    expect(describeBlocked(blocked, nameOf, 'Academia')).toBe(
      'Afundo fica só nesta sessão: não dá para fazer em Academia.',
    );
    expect(describeBlocked(blocked, nameOf, null)).toBe(
      'Afundo fica só nesta sessão: não dá para fazer no ambiente deste treino.',
    );
  });
});

const ids = [SQUAT, PUSH_UP, LUNGE, PLANK];
const prescription = fc.record({
  sets: fc.integer({ min: 1, max: 10 }),
  reps: fc.constant({ min: 8, max: 12 }),
  seconds: fc.constant(null),
  loadKg: fc.option(fc.integer({ min: 0, max: 100 }), { nil: null }),
  loadMode: fc.constant('total' as const),
  restSeconds: fc.integer({ min: 0, max: 300 }),
  isUnilateral: fc.constant(false),
});
const planArb = fc.uniqueArray(
  fc.record({
    id: fc.constantFrom('we-1', 'we-2', 'we-3'),
    exerciseId: fc.constantFrom(...ids),
    prescription,
  }),
  { selector: (p) => p.id, maxLength: 3 },
);
const sessionArb = fc.uniqueArray(
  fc.record({
    id: fc.constantFrom('se-1', 'se-2', 'se-3', 'se-4', 'se-5'),
    exerciseId: fc.constantFrom(...ids),
    workoutExerciseId: fc.constantFrom('we-1', 'we-2', 'we-3', null),
    origin: fc.constantFrom(...SESSION_ORIGINS),
    skipped: fc.boolean(),
    prescription,
  }),
  { selector: (s) => s.id, maxLength: 5 },
);

describe('qualquer sessão', () => {
  it('EXE-08, EXE-06: nada pulado ou adaptado vai; troca e adição só possíveis no ambiente; cada exercício uma vez', async () => {
    await fc.assert(
      fc.property(
        sessionArb,
        fc.option(planArb, { nil: null }),
        fc.subarray(ids),
        (session, planRows, available) => {
          const { changes, blocked } = planChanges(session, planRows, (id) =>
            available.includes(id),
          );
          const byId = new Map<string, SessionItem>(session.map((s) => [s.id, s]));
          const touched = [...changes, ...blocked].map((c) => c.sessionExerciseId);
          expect(new Set(touched).size).toBe(touched.length);
          for (const id of touched) {
            const item = byId.get(id)!;
            expect(item.skipped).toBe(false);
            expect(item.origin).not.toBe('adapted');
          }
          for (const change of changes) {
            if (change.kind !== 'prescription') {
              expect(available).toContain(change.exerciseId);
            }
            expect(change.prescription).toEqual(byId.get(change.sessionExerciseId)!.prescription);
          }
          for (const b of blocked) expect(available).not.toContain(b.exerciseId);
          if (planRows === null) expect(touched).toEqual([]);
        },
      ),
      { numRuns: propertyRuns() },
    );
  });
});
