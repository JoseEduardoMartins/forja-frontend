import { and, eq, isNull } from 'drizzle-orm';

import type { LocalContext } from '../../src/data/local/context';
import { createBodyMeasurementsRepository } from '../../src/data/repositories/body-measurements';
import { createCustomExercisesRepository } from '../../src/data/repositories/custom-exercises';
import { createEnvironmentsRepository } from '../../src/data/repositories/environments';
import { createExercisePreferencesRepository } from '../../src/data/repositories/exercise-preferences';
import { createExportRepository, EXPORT_FORMAT } from '../../src/data/repositories/export';
import { createHealthScreeningsRepository } from '../../src/data/repositories/health-screenings';
import { createLimitationsRepository } from '../../src/data/repositories/limitations';
import { createPlansRepository } from '../../src/data/repositories/plans';
import {
  createPreferencesRepository,
  createProfileRepository,
} from '../../src/data/repositories/profile';
import { createSessionEnd } from '../../src/data/repositories/session-end';
import { createSessionsRepository } from '../../src/data/repositories/sessions';
import { SYNC_TABLES, syncColumn, syncTable } from '../../src/data/sync/tables';
import { CONSENT_VERSION } from '../../src/domain/profile/consent';
import { SCREENING_QUESTIONS, type ScreeningAnswers } from '../../src/domain/profile/screening';
import { buildPrescription, exerciseBySlug, muscleId } from '../builders/domain';
import { buildLocalContext, equipmentId } from '../builders/local-context';

const OTHER_ID = '0b0b0b0b-0000-4000-8000-00000000000b';
const noRisk = Object.fromEntries(
  SCREENING_QUESTIONS.map((q) => [q.key, false]),
) as ScreeningAnswers;

/** Uma conta com um pouco de tudo: perfil, pesos, saúde, ambiente, plano, exercício próprio e sessão. */
function fill(ctx: LocalContext, name: string) {
  createProfileRepository(ctx).save({ name, birthDate: '1990-05-20', heightCm: 170 });
  const weights = createBodyMeasurementsRepository(ctx);
  weights.add({ weightKg: 72.5, measuredAt: '2027-03-01T10:00:00.000Z' });
  const wrong = weights.add({ weightKg: 7.25, measuredAt: '2027-03-02T10:00:00.000Z' });
  weights.remove(wrong.id);
  createPreferencesRepository(ctx).save({ goal: 'strength', daysPerWeek: 3, sessionMinutes: 45 });
  createHealthScreeningsRepository(ctx).record({
    answers: noRisk,
    consent: { version: CONSENT_VERSION, acceptedAt: '2027-03-01T10:00:00.000Z' },
  });
  createLimitationsRepository(ctx).replace([{ bodyArea: 'knee' }]);
  const gym = createEnvironmentsRepository(ctx).create({
    name: `Academia de ${name}`,
    type: 'gym',
    isDefault: true,
    equipment: [
      { equipmentId: equipmentId('barbell') },
      { equipmentId: equipmentId('flat-bench') },
    ],
  });
  const custom = createCustomExercisesRepository(ctx).create({
    name: `Elevação de ${name}`,
    instructions: 'Costas no sofá, pés no chão.',
    movementPattern: 'hinge',
    difficulty: 1,
    impact: 'low',
    tracksReps: true,
    tracksTime: false,
    tracksLoad: false,
    loadMode: 'added',
    muscles: [{ muscleGroupId: muscleId('glutes'), role: 'primary' }],
    equipmentIds: [],
    contraindications: [],
  });
  createExercisePreferencesRepository(ctx).set(exerciseBySlug('push-up').id, 'favorite');
  const plans = createPlansRepository(ctx);
  const a = plans.createManual({ days: 3, environmentId: gym.id }).workouts[0]!;
  plans.addExercise(
    a.id,
    exerciseBySlug('barbell-bench-press').id,
    buildPrescription({ loadKg: 40, loadMode: 'total' }),
  );
  plans.addExercise(a.id, custom, buildPrescription());
  const sessions = createSessionsRepository(ctx);
  const session = sessions.start({ workoutId: a.id });
  [12, 12, 12].forEach((reps, i) =>
    sessions.recordSet(session.exercises[0]!.id, i + 1, { reps, durationS: null, loadKg: 40 }),
  );
  createSessionEnd(ctx).finish(session.id);
  return { custom };
}

function setup() {
  const local = buildLocalContext();
  const other: LocalContext = { ...local.ctx, userId: OTHER_ID };
  const mine = fill(local.ctx, 'Ana');
  const theirs = fill(other, 'Bruno');
  return { ...local, mine, theirs, doc: createExportRepository(local.ctx).build() };
}

describe('exportar os dados (LGPD)', () => {
  it('USR-09: traz toda tabela com dono, cada uma com todas as linhas vivas da conta', () => {
    const { db, ctx, doc } = setup();
    expect(doc).toMatchObject({
      format: EXPORT_FORMAT,
      version: 1,
      exportedAt: expect.any(String),
    });
    for (const spec of SYNC_TABLES.filter((t) => t.owner)) {
      const live = db
        .select()
        .from(syncTable(spec.name))
        .where(
          and(
            eq(syncColumn(spec.name, spec.owner!), ctx.userId),
            isNull(syncColumn(spec.name, 'deleted_at')),
          ),
        )
        .all();
      expect({ table: spec.name, rows: doc.tables[spec.name]?.length }).toEqual({
        table: spec.name,
        rows: live.length,
      });
    }
    // Um pouco de tudo, de fato: nenhuma tabela da conta ficou vazia neste cenário.
    const empty = SYNC_TABLES.filter((t) => t.owner && doc.tables[t.name]!.length === 0).map(
      (t) => t.name,
    );
    expect(empty).toEqual([]);
  });

  it('USR-09: nada da outra conta, do catálogo global nem das linhas apagadas', () => {
    const { doc, mine, theirs } = setup();
    const text = JSON.stringify(doc);
    expect(text).not.toContain(OTHER_ID);
    expect(text).not.toContain('Bruno');
    expect(text).not.toContain(theirs.custom);
    // O catálogo global fica de fora; o exercício próprio vem, com as partes dele.
    expect(doc.tables.exercises!.map((e) => e.id)).toEqual([mine.custom]);
    expect(doc.tables.exercise_muscles).toEqual([
      expect.objectContaining({ exercise_id: mine.custom, role: 'primary' }),
    ]);
    expect(doc.tables.exercise_equipment).toEqual([]);
    // A medida apagada não vem.
    expect(doc.tables.body_measurements!.map((m) => m.weight_kg)).toEqual([72.5]);
    expect(doc.tables.sync_outbox).toBeUndefined();
    expect(doc.tables.muscle_groups).toBeUndefined();
  });

  it('USR-09: usa os nomes de coluna do banco, com os valores legíveis', () => {
    const { doc } = setup();
    expect(doc.tables.profiles).toEqual([
      expect.objectContaining({ name: 'Ana', birth_date: '1990-05-20', height_cm: 170 }),
    ]);
    expect(doc.tables.training_environments![0]).toMatchObject({
      name: 'Academia de Ana',
      is_default: true,
    });
    expect(doc.tables.session_sets!.map((s) => [s.reps, s.load_kg])).toEqual([
      [12, 40],
      [12, 40],
      [12, 40],
    ]);
  });
});
