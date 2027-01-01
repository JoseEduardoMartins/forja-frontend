import * as fc from 'fast-check';

import { buildPrescription } from '../../../tests/builders/domain';
import { session, type SetSpec } from '../../../tests/builders/progression';
import type { Prescription } from '../types';
import {
  chartMetric,
  formatMetric,
  isBetter,
  METRIC_LABELS,
  metricSeries,
  recordMetric,
  sessionValue,
  type ExerciseSession,
} from './metrics';

const benchPlan = buildPrescription({ reps: { min: 8, max: 12 }, loadKg: 40, loadMode: 'total' });
const pullUpAssisted = buildPrescription({ loadKg: 20, loadMode: 'assisted' });
const pushUps = buildPrescription({ reps: { min: 10, max: 15 } });
const plank = buildPrescription({ reps: null, seconds: { min: 30, max: 45 } });
const tempoSquat = buildPrescription({ reps: { min: 6, max: 8 }, seconds: { min: 3, max: 4 } });
const bike = buildPrescription({ reps: null, seconds: { min: 600, max: 900 } });

const setsOf = (p: Prescription, specs: SetSpec[]) => session(p, specs).sets;

describe('métrica de cada exercício (decisão 138)', () => {
  it.each([
    ['carga e repetições', benchPlan, 'squat', 'load'],
    ['carga assistida', pullUpAssisted, 'vertical_pull', 'assistance'],
    ['só repetições', pushUps, 'horizontal_push', 'reps'],
    ['repetições e tempo', tempoSquat, 'squat', 'reps'],
    ['só tempo (isometria)', plank, 'core', 'time'],
    ['cardio só com tempo', bike, 'cardio', 'total_time'],
  ] as const)('EXE-18: %s mede %s', (_name, p, pattern, kind) => {
    expect(chartMetric(p, pattern)).toBe(kind);
  });

  it('EXE-18: o recorde do cardio é o maior tempo de uma série, não a soma (decisão 137)', () => {
    expect(recordMetric(bike)).toBe('time');
  });

  it.each([
    [
      'load',
      benchPlan,
      [
        { reps: 10, kg: 40 },
        { reps: 8, kg: 42.5 },
        { reps: 12, kg: 50, warmup: true },
      ],
      42.5,
    ],
    [
      'assistance',
      pullUpAssisted,
      [
        { reps: 6, kg: 20 },
        { reps: 5, kg: 15 },
      ],
      15,
    ],
    ['reps', pushUps, [12, 15, null], 15],
    ['time', plank, [{ s: 40 }, { s: 45 }, { s: 60, warmup: true }], 45],
    ['total_time', bike, [{ s: 600 }, { s: 300 }], 900],
  ] as const)(
    'EXE-18: valor da sessão em %s ignora aquecimento e séries não concluídas',
    (kind, p, specs, expected) => {
      expect(sessionValue(kind, setsOf(p, [...specs]))).toBe(expected);
    },
  );

  it('EXE-18: série com valores mas não concluída fica de fora', () => {
    const open = { isWarmup: false, reps: 8, durationS: null, loadKg: 100, completedAt: null };
    expect(sessionValue('load', [...setsOf(benchPlan, [{ reps: 8, kg: 40 }]), open])).toBe(40);
  });

  it('EXE-18: sessão sem série concluída não tem valor', () => {
    expect(sessionValue('reps', setsOf(pushUps, [null, null]))).toBeNull();
    expect(sessionValue('load', setsOf(benchPlan, [{ kg: 40, reps: 8, warmup: true }]))).toBeNull();
  });

  it('EXE-18: na assistida, menos ajuda é melhor; nas outras, mais', () => {
    expect(isBetter('assistance', 10, 20)).toBe(true);
    expect(isBetter('load', 10, 20)).toBe(false);
    expect(isBetter('reps', 12, 12)).toBe(false);
  });

  it('EXE-18: a métrica vem em texto, com o nome', () => {
    expect(formatMetric('load', 42.5)).toBe('42,5 kg');
    expect(formatMetric('reps', 1)).toBe('1 repetição');
    expect(formatMetric('reps', 12)).toBe('12 repetições');
    expect(formatMetric('time', 90)).toBe('1 min 30 s');
    expect(METRIC_LABELS.assistance).toBe('Menor ajuda');
  });
});

describe('pontos do gráfico (decisão 138)', () => {
  const entry = (
    id: string,
    finishedAt: string | null,
    p: Prescription,
    specs: SetSpec[],
    status: ExerciseSession['status'] = 'completed',
  ): ExerciseSession => ({
    sessionId: id,
    status,
    finishedAt,
    prescription: p,
    sets: setsOf(p, specs),
  });

  it('EXE-18: só sessões concluídas, da mais antiga para a mais recente', () => {
    const series = metricSeries(
      [
        entry('c', '2027-03-03T10:00:00.000Z', benchPlan, [{ reps: 8, kg: 45 }]),
        entry('a', '2027-03-01T10:00:00.000Z', benchPlan, [{ reps: 8, kg: 40 }]),
        entry('x', '2027-03-02T10:00:00.000Z', benchPlan, [{ reps: 8, kg: 80 }], 'abandoned'),
        entry('y', null, benchPlan, [{ reps: 8, kg: 90 }], 'in_progress'),
        entry('b', '2027-03-02T12:00:00.000Z', benchPlan, [{ reps: 8, kg: 42.5 }]),
      ],
      'horizontal_push',
    );
    expect(series).toEqual({
      kind: 'load',
      points: [
        { sessionId: 'a', finishedAt: '2027-03-01T10:00:00.000Z', value: 40 },
        { sessionId: 'b', finishedAt: '2027-03-02T12:00:00.000Z', value: 42.5 },
        { sessionId: 'c', finishedAt: '2027-03-03T10:00:00.000Z', value: 45 },
      ],
    });
  });

  it('EXE-18: sessões com outros controles ficam fora; vale a métrica da mais recente', () => {
    const series = metricSeries(
      [
        entry('old', '2027-03-01T10:00:00.000Z', benchPlan, [{ reps: 8, kg: 40 }]),
        entry('tempo', '2027-03-02T10:00:00.000Z', tempoSquat, [{ reps: 7, s: 3 }]),
        entry('new', '2027-03-03T10:00:00.000Z', pushUps, [14]),
        entry('new2', '2027-03-04T10:00:00.000Z', pushUps, [15]),
      ],
      'horizontal_push',
    );
    expect(series?.kind).toBe('reps');
    expect(series?.points.map((p) => p.sessionId)).toEqual(['new', 'new2']);
  });

  it('EXE-18: sessão sem valor não vira ponto; sem sessão concluída, não há gráfico', () => {
    expect(
      metricSeries(
        [
          entry('a', '2027-03-01T10:00:00.000Z', pushUps, [null]),
          entry('b', '2027-03-02T10:00:00.000Z', pushUps, [12]),
        ],
        'horizontal_push',
      )?.points.map((p) => p.sessionId),
    ).toEqual(['b']);
    expect(metricSeries([entry('a', null, pushUps, [12], 'in_progress')], 'core')).toBeNull();
  });

  it('EXE-18: todo ponto é um número finito e não negativo, em ordem (propriedade)', () => {
    const spec = fc.oneof(
      fc.constant(null),
      fc.record({
        reps: fc.option(fc.integer({ min: 0, max: 100 })),
        kg: fc.option(fc.double({ min: 0, max: 500, noNaN: true })),
        warmup: fc.boolean(),
      }),
    );
    return fc.assert(
      fc.property(
        fc.array(
          fc.record({
            day: fc.integer({ min: 1, max: 28 }),
            status: fc.constantFrom('completed', 'abandoned', 'in_progress'),
            specs: fc.array(spec, { maxLength: 5 }),
          }),
          { maxLength: 12 },
        ),
        (rows) => {
          const series = metricSeries(
            rows.map((r, i) =>
              entry(
                `s${i}`,
                r.status === 'in_progress'
                  ? null
                  : `2027-03-${String(r.day).padStart(2, '0')}T10:00:00.000Z`,
                benchPlan,
                r.specs,
                r.status,
              ),
            ),
            'horizontal_push',
          );
          for (const point of series?.points ?? []) {
            expect(Number.isFinite(point.value) && point.value >= 0).toBe(true);
          }
          const dates = (series?.points ?? []).map((p) => p.finishedAt);
          expect(dates).toEqual([...dates].sort());
        },
      ),
    );
  });
});
