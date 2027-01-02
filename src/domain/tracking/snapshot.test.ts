import * as fc from 'fast-check';

import { propertyRuns } from '../../../tests/support/property-runs';
import { workoutControlsSchema, type WorkoutControls } from '../controls/schema';
import {
  environmentFromSnapshot,
  environmentSnapshot,
  fromSnapshot,
  prescriptionOf,
  skippedOf,
  toSnapshot,
  type SessionPrescription,
} from './snapshot';

const benchPress: WorkoutControls = {
  sets: 3,
  restSeconds: 90,
  tracksReps: true,
  tracksTime: false,
  tracksLoad: true,
  loadMode: 'total',
  repsMin: 8,
  repsMax: 12,
  durationMinS: null,
  durationMaxS: null,
  targetLoadKg: 40,
};
const plank: WorkoutControls = {
  sets: 3,
  restSeconds: 60,
  tracksReps: true,
  tracksTime: true,
  tracksLoad: false,
  loadMode: null,
  repsMin: 4,
  repsMax: 6,
  durationMinS: 20,
  durationMaxS: 30,
  targetLoadKg: null,
};
const session = (controls: WorkoutControls): SessionPrescription => ({
  ...controls,
  isUnilateral: false,
  origin: 'plan',
});

describe('cópia da prescrição ao iniciar (decisão 110)', () => {
  it('EXE-10: grava séries, faixas, carga, descanso e controles no formato do banco', () => {
    expect(toSnapshot(session(benchPress))).toEqual({
      sets: 3,
      rest_s: 90,
      tracks_reps: true,
      tracks_time: false,
      tracks_load: true,
      load_mode: 'total',
      reps_min: 8,
      reps_max: 12,
      duration_min_s: null,
      duration_max_s: null,
      target_load_kg: 40,
      is_unilateral: false,
      origin: 'plan',
    });
  });

  it('EXE-10: ler a cópia devolve o mesmo, para qualquer prescrição válida', async () => {
    const range = fc
      .tuple(fc.integer({ min: 1, max: 50 }), fc.integer({ min: 0, max: 50 }))
      .map(([min, extra]) => ({ min, max: min + extra }));
    const arbitrary = fc
      .record({
        sets: fc.integer({ min: 1, max: 10 }),
        restSeconds: fc.integer({ min: 0, max: 600 }),
        reps: fc.option(range, { nil: null }),
        time: fc.option(range, { nil: null }),
        load: fc.option(
          fc.record({
            mode: fc.constantFrom('total', 'per_side', 'added', 'assisted' as const),
            kg: fc.option(
              fc.integer({ min: 0, max: 40000 }).map((c) => c / 40),
              { nil: null },
            ),
          }),
          { nil: null },
        ),
        isUnilateral: fc.boolean(),
        origin: fc.constantFrom('plan', 'adapted', 'swapped', 'added' as const),
      })
      .filter((r) => r.reps !== null || r.time !== null);
    await fc.assert(
      fc.property(arbitrary, (r) => {
        const p: SessionPrescription = {
          sets: r.sets,
          restSeconds: r.restSeconds,
          tracksReps: r.reps !== null,
          tracksTime: r.time !== null,
          tracksLoad: r.load !== null,
          loadMode: r.load?.mode ?? null,
          repsMin: r.reps?.min ?? null,
          repsMax: r.reps?.max ?? null,
          durationMinS: r.time?.min ?? null,
          durationMaxS: r.time?.max ?? null,
          targetLoadKg: r.load?.kg ?? null,
          isUnilateral: r.isUnilateral,
          origin: r.origin,
        };
        expect(workoutControlsSchema.safeParse(p).success).toBe(true);
        expect(fromSnapshot(toSnapshot(p))).toEqual(p);
      }),
      { numRuns: propertyRuns() },
    );
  });

  it.each([
    ['sem repetições nem tempo', { tracks_reps: false, reps_min: null, reps_max: null }],
    ['repetições desligadas com faixa', { tracks_reps: false, tracks_time: true }],
    ['mínimo acima do máximo', { reps_min: 13 }],
    ['séries acima de 10', { sets: 11 }],
    ['carga ligada sem modo', { load_mode: null }],
    ['carga negativa', { target_load_kg: -1 }],
    ['descanso negativo', { rest_s: -5 }],
    ['origem desconhecida', { origin: 'outra' }],
  ])('EXE-10: cópia inválida é recusada, como no banco (%s)', (_, change) => {
    const raw = { ...toSnapshot(session(benchPress)), ...change };
    expect(() => fromSnapshot(raw)).toThrow();
  });

  it('EXE-10: cópia de quem não sabia a origem ou o unilateral (outro aparelho) vale como do plano', () => {
    const raw: Record<string, unknown> = { ...toSnapshot(session(plank)) };
    delete raw.origin;
    delete raw.is_unilateral;
    expect(fromSnapshot(raw)).toEqual({ ...plank, isUnilateral: false, origin: 'plan' });
  });

  it('EXE-10: o ambiente vai com nome e equipamentos, com quantidade e cargas', () => {
    expect(
      environmentSnapshot('Casa', [
        {
          equipmentId: 'e1',
          quantity: 2,
          availableLoadsKg: [4, 6],
          loadStepKg: null,
          maxLoadKg: null,
          safetyConfirmedAt: null,
        },
      ]),
    ).toEqual({
      name: 'Casa',
      equipment: [
        {
          equipment_id: 'e1',
          quantity: 2,
          available_loads_kg: [4, 6],
          load_step_kg: null,
          max_load_kg: null,
          safety_confirmed_at: null,
        },
      ],
    });
  });

  it('EXE-10: o ambiente copiado volta no formato do domínio, com o objeto confirmado (decisão 119)', () => {
    const raw = environmentSnapshot('Casa', [
      {
        equipmentId: 'e1',
        quantity: 2,
        availableLoadsKg: [4, 6],
        loadStepKg: null,
        maxLoadKg: null,
        safetyConfirmedAt: null,
      },
      {
        equipmentId: 'e2',
        quantity: 1,
        availableLoadsKg: null,
        loadStepKg: 2.5,
        maxLoadKg: 50,
        safetyConfirmedAt: '2027-03-01T10:00:00.000Z',
      },
    ]);
    expect(environmentFromSnapshot(raw)).toEqual({
      name: 'Casa',
      equipment: [
        {
          equipmentId: 'e1',
          quantity: 2,
          availableLoadsKg: [4, 6],
          loadStepKg: null,
          maxLoadKg: null,
          safetyConfirmed: false,
        },
        {
          equipmentId: 'e2',
          quantity: 1,
          availableLoadsKg: null,
          loadStepKg: 2.5,
          maxLoadKg: 50,
          safetyConfirmed: true,
        },
      ],
    });
    expect(environmentFromSnapshot(null)).toBeNull();
    expect(environmentFromSnapshot({ name: 'Casa' })).toBeNull();
  });

  it('EXE-14: o pulo só entra na cópia de quem foi pulado e volta ao ler', () => {
    expect(toSnapshot(session(plank))).not.toHaveProperty('skipped');
    expect(skippedOf(toSnapshot(session(plank)))).toBe(false);
    expect(skippedOf(toSnapshot(session(plank), true))).toBe(true);
    expect(fromSnapshot(toSnapshot(session(plank), true))).toEqual(session(plank));
    expect(skippedOf({ skipped: 'sim' })).toBe(false);
    expect(skippedOf(null)).toBe(false);
  });

  it('EXE-10: a cópia vira a prescrição para mostrar ("3 × 8–12, 40 kg"), só com os controles ligados', () => {
    expect(prescriptionOf({ ...session(benchPress), isUnilateral: true })).toEqual({
      sets: 3,
      reps: { min: 8, max: 12 },
      seconds: null,
      loadKg: 40,
      loadMode: 'total',
      restSeconds: 90,
      isUnilateral: true,
    });
    expect(prescriptionOf(session(plank))).toMatchObject({
      reps: { min: 4, max: 6 },
      seconds: { min: 20, max: 30 },
      loadKg: null,
      loadMode: null,
    });
  });
});
