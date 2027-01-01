import { buildPrescription } from '../../../tests/builders/domain';
import { session, type SetSpec } from '../../../tests/builders/progression';
import type { Prescription } from '../types';
import { sessionSummary, type PastExercise, type SummaryExercise } from './summary';

const bench = buildPrescription({ reps: { min: 8, max: 12 }, loadKg: 40, loadMode: 'total' });
const pushUps = buildPrescription({ reps: { min: 10, max: 15 } });
const plank = buildPrescription({ reps: null, seconds: { min: 30, max: 45 } });
const assisted = buildPrescription({ loadKg: 20, loadMode: 'assisted' });

const setsOf = (p: Prescription, specs: SetSpec[]) => session(p, specs).sets;

const now = {
  id: 'today',
  startedAt: '2027-03-10T10:00:00.000Z',
  finishedAt: '2027-03-10T10:52:30.000Z',
  environmentId: 'gym',
};

const mine = (
  exerciseId: string,
  p: Prescription,
  specs: SetSpec[],
  extra: Partial<SummaryExercise> = {},
): SummaryExercise => ({
  exerciseId,
  name: `Nome de ${exerciseId}`,
  prescription: p,
  sets: setsOf(p, specs),
  skipped: false,
  environmentBound: false,
  ...extra,
});

const before = (
  exerciseId: string,
  p: Prescription,
  specs: SetSpec[],
  extra: Partial<PastExercise> = {},
): PastExercise => ({
  sessionId: 'past',
  exerciseId,
  status: 'completed',
  finishedAt: '2027-03-05T10:00:00.000Z',
  environmentId: 'gym',
  prescription: p,
  sets: setsOf(p, specs),
  ...extra,
});

describe('resumo da sessão (EXE-19)', () => {
  it('EXE-19: duração, séries concluídas sem aquecimento e exercícios pulados', () => {
    const summary = sessionSummary(
      {
        ...now,
        exercises: [
          mine('bench', bench, [{ reps: 10, kg: 20, warmup: true }, 10, 10, null]),
          mine('push', pushUps, [12, 12]),
          mine('plank', plank, [], { skipped: true }),
        ],
      },
      [],
    );
    expect(summary).toEqual({
      durationSeconds: 52 * 60 + 30,
      workingSets: 4,
      warmupSets: 1,
      skippedExercises: 1,
      records: [],
    });
  });

  it('EXE-19: fim antes do início (relógios de aparelhos diferentes) não dá duração negativa', () => {
    expect(
      sessionSummary({ ...now, finishedAt: '2027-03-10T09:59:00.000Z', exercises: [] }, [])
        .durationSeconds,
    ).toBe(0);
  });
});

describe('recordes (decisão 137)', () => {
  const summaryWith = (exercises: SummaryExercise[], past: PastExercise[]) =>
    sessionSummary({ ...now, exercises }, past).records;

  it('EXE-19: superar a maior carga anterior é recorde, com o valor anterior', () => {
    expect(
      summaryWith(
        [
          mine('bench', bench, [
            { reps: 8, kg: 45 },
            { reps: 8, kg: 42.5 },
          ]),
        ],
        [
          before('bench', bench, [{ reps: 8, kg: 40 }], { sessionId: 'older' }),
          before('bench', bench, [{ reps: 10, kg: 42.5 }]),
          before('bench', bench, [{ reps: 8, kg: 41 }], { sessionId: 'oldest' }),
        ],
      ),
    ).toEqual([
      { exerciseId: 'bench', name: 'Nome de bench', kind: 'load', value: 45, previous: 42.5 },
    ]);
  });

  it('EXE-19: igualar não é recorde; na primeira vez também não há recorde', () => {
    expect(
      summaryWith(
        [mine('bench', bench, [{ reps: 8, kg: 42.5 }])],
        [before('bench', bench, [{ reps: 8, kg: 42.5 }])],
      ),
    ).toEqual([]);
    expect(summaryWith([mine('bench', bench, [{ reps: 8, kg: 100 }])], [])).toEqual([]);
  });

  it.each([
    ['só repetições: mais repetições numa série', pushUps, [15], [14], 'reps', 15],
    ['só tempo: maior tempo', plank, [{ s: 50 }], [{ s: 45 }], 'time', 50],
    [
      'assistida: menos ajuda',
      assisted,
      [{ reps: 5, kg: 10 }],
      [{ reps: 5, kg: 15 }],
      'assistance',
      10,
    ],
  ] as const)('EXE-19: %s', (_name, p, now, old, kind, value) => {
    expect(summaryWith([mine('x', p, [...now])], [before('x', p, [...old])])).toMatchObject([
      { kind, value },
    ]);
  });

  it('EXE-19: só contam sessões concluídas, anteriores a esta e com os mesmos controles', () => {
    const records = summaryWith(
      [mine('bench', bench, [{ reps: 8, kg: 45 }])],
      [
        before('bench', bench, [{ reps: 8, kg: 90 }], { status: 'abandoned' }),
        before('bench', bench, [{ reps: 8, kg: 90 }], { finishedAt: '2027-03-11T10:00:00.000Z' }),
        before('bench', bench, [{ reps: 8, kg: 90 }], { sessionId: 'today' }),
        before('bench', pushUps, [30]),
        before('bench', bench, [{ reps: 8, kg: 40 }]),
        before('other', bench, [{ reps: 8, kg: 90 }]),
      ],
    );
    expect(records).toMatchObject([{ exerciseId: 'bench', value: 45, previous: 40 }]);
  });

  it('EXE-19: máquina ou polia só compara no mesmo ambiente; peso livre compara em todos', () => {
    const past = [
      before('m', bench, [{ reps: 8, kg: 80 }], { environmentId: 'other-gym' }),
      before('m', bench, [{ reps: 8, kg: 40 }]),
    ];
    expect(
      summaryWith([mine('m', bench, [{ reps: 8, kg: 50 }], { environmentBound: true })], past),
    ).toMatchObject([{ value: 50, previous: 40 }]);
    expect(summaryWith([mine('m', bench, [{ reps: 8, kg: 50 }])], past)).toEqual([]);
  });

  it('EXE-19: o mesmo exercício duas vezes na sessão dá um recorde só', () => {
    const records = summaryWith(
      [mine('push', pushUps, [12]), mine('push', pushUps, [16])],
      [before('push', pushUps, [14])],
    );
    expect(records).toEqual([
      { exerciseId: 'push', name: 'Nome de push', kind: 'reps', value: 16, previous: 14 },
    ]);
  });

  it('EXE-19: aquecimento não conta para o recorde', () => {
    expect(
      summaryWith(
        [
          mine('bench', bench, [
            { reps: 8, kg: 60, warmup: true },
            { reps: 8, kg: 40 },
          ]),
        ],
        [before('bench', bench, [{ reps: 8, kg: 42.5 }])],
      ),
    ).toEqual([]);
  });
});
