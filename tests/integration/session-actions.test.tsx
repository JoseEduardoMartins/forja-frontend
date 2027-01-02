import { act, fireEvent, renderRouter, screen, within } from 'expo-router/testing-library';

import type { LocalContext } from '../../src/data/local/context';
import { createEnvironmentsRepository } from '../../src/data/repositories/environments';
import { createHealthScreeningsRepository } from '../../src/data/repositories/health-screenings';
import { createPlansRepository } from '../../src/data/repositories/plans';
import { createPreferencesRepository } from '../../src/data/repositories/profile';
import { createSessionsRepository } from '../../src/data/repositories/sessions';
import { availableExercises } from '../../src/domain/environment/availability';
import { environmentFromSnapshot } from '../../src/domain/tracking/snapshot';
import { CONSENT_VERSION } from '../../src/domain/profile/consent';
import { SCREENING_QUESTIONS, type ScreeningAnswers } from '../../src/domain/profile/screening';
import { PRESCRIPTION_MESSAGES } from '../../src/domain/workout/edit';
import type { DayChange } from '../../src/domain/workout/environment-change';
import type { AuthRuntime } from '../../src/features/auth/runtime';
import type { SessionDevice } from '../../src/features/session/device';
import { resetSessionTimers } from '../../src/features/session/timers';
import type { DataRuntime } from '../../src/features/sync/runtime';
import { buildPrescription, domainCatalog, exerciseBySlug } from '../builders/domain';
import { equipmentId } from '../builders/local-context';
import { pressTwiceAtOnce } from '../support/double-press';
import { ANA, fakeAuthRuntime } from '../support/fake-auth-runtime';
import { fakeDataRuntime } from '../support/fake-data-runtime';
import { fakeSessionDevice } from '../support/fake-session-device';

let mockRuntime: AuthRuntime;
jest.mock('@/features/auth/runtime', () => ({ getAuthRuntime: () => mockRuntime }));
let mockData: DataRuntime;
jest.mock('@/features/sync/runtime', () => ({ getDataRuntime: () => mockData }));
let mockDevice: SessionDevice;
jest.mock('@/features/session/device', () => ({ getSessionDevice: () => mockDevice }));

async function settle() {
  for (let i = 0; i < 20; i++) await act(async () => Promise.resolve());
}

const noRisk = Object.fromEntries(
  SCREENING_QUESTIONS.map((q) => [q.key, false]),
) as ScreeningAnswers;
const SQUAT = exerciseBySlug('barbell-back-squat');
const PUSH_UP = exerciseBySlug('push-up');
const BODYWEIGHT_SQUAT = exerciseBySlug('bodyweight-squat');
const KB_DEADLIFT = exerciseBySlug('kettlebell-deadlift');

/**
 * Ana com a "Academia" (barra, rack e colchonete), a "Casa" (colchonete e kettlebell de 12 kg) e
 * um plano de três dias na Academia. A: agachamento com barra (3 × 8–12, 40 kg, 90 s) e flexão
 * (2 × 8–12, 60 s). A sessão do Treino A já começou, na Academia ou, com `elsewhere`, na Casa,
 * sem o agachamento, que não dá para fazer lá.
 */
async function open(options: { elsewhere?: boolean } = {}) {
  const data = fakeDataRuntime();
  const ids = { a: '', b: '', gym: '', home: '', squat: '', pushUp: '' };
  let sessionId = '';
  data.seed(ANA.id, (ctx: LocalContext) => {
    createPreferencesRepository(ctx).save({
      goal: 'general_health',
      daysPerWeek: 3,
      sessionMinutes: 45,
      trainingStyle: 'balanced',
      priorityMuscleIds: [],
    });
    createHealthScreeningsRepository(ctx).record({
      answers: noRisk,
      consent: { version: CONSENT_VERSION, acceptedAt: '2027-03-01T10:00:00.000Z' },
    });
    const environments = createEnvironmentsRepository(ctx);
    ids.gym = environments.create({
      name: 'Academia',
      type: 'gym',
      isDefault: true,
      equipment: ['barbell', 'squat-rack', 'mat'].map((slug) => ({
        equipmentId: equipmentId(slug),
      })),
    }).id;
    ids.home = environments.create({
      name: 'Casa',
      type: 'home',
      equipment: [
        { equipmentId: equipmentId('mat') },
        { equipmentId: equipmentId('kettlebell'), availableLoadsKg: [12] },
      ],
    }).id;
    const plans = createPlansRepository(ctx);
    const [a, b] = plans.createManual({ days: 3, environmentId: ids.gym }).workouts;
    Object.assign(ids, { a: a!.id, b: b!.id });
    ids.squat = plans.addExercise(
      a!.id,
      SQUAT.id,
      buildPrescription({ loadKg: 40, loadMode: 'total' }),
    ).id;
    ids.pushUp = plans.addExercise(
      a!.id,
      PUSH_UP.id,
      buildPrescription({ sets: 2, restSeconds: 60 }),
    ).id;
    plans.addExercise(b!.id, PUSH_UP.id, buildPrescription());
    const changes: DayChange[] = [
      { kind: 'removed', fromExerciseId: SQUAT.id, reason: 'equipment' },
      {
        kind: 'kept',
        fromExerciseId: PUSH_UP.id,
        exerciseId: PUSH_UP.id,
        prescription: buildPrescription({ sets: 2, restSeconds: 60 }),
        tier: null,
        loadHint: null,
      },
    ];
    sessionId = createSessionsRepository(ctx).start(
      options.elsewhere
        ? { workoutId: ids.a, environmentId: ids.home, changes }
        : { workoutId: ids.a },
    ).id;
  });
  const device = fakeSessionDevice();
  mockDevice = device.device;
  mockRuntime = (await fakeAuthRuntime({ signedIn: true })).runtime;
  mockData = data.runtime;
  await renderRouter('./app', { initialUrl: `/session/${sessionId}` });
  await screen.findAllByRole('header');
  await settle();
  const ctx = () => ({
    db: data.files.get(ANA.id)!.db,
    userId: ANA.id,
    now: () => '2027-03-10T12:00:00.000Z',
    newId: () => `outro-${Math.random()}`,
  });
  return {
    ids,
    sessionId,
    calls: device.calls,
    session: () => createSessionsRepository(ctx()).get(sessionId)!,
    sessions: () => createSessionsRepository(ctx()),
    environments: () => createEnvironmentsRepository(ctx()),
    dayA: () => createPlansRepository(ctx()).active()!.workouts[0]!.exercises,
  };
}

const tap = async (testID: string) => {
  await fireEvent.press(screen.getByTestId(testID));
  await settle();
};
const type = async (testID: string, text: string) => {
  await fireEvent.changeText(screen.getByTestId(testID), text);
  await settle();
};
const value = (testID: string) => screen.getByTestId(testID).props.value as string;
/** Conclui a série atual com o que já vem preenchido e pula o descanso. */
const doSet = async () => {
  await tap('set-done');
  if (screen.queryByTestId('session-rest-skip')) await tap('session-rest-skip');
};

afterEach(() => resetSessionTimers());

describe('pular exercício (EXE-14)', () => {
  it('EXE-14: pular passa a vez ao próximo, fica marcado e dá para voltar', async () => {
    const app = await open();
    await tap('session-exercise-0-skip');
    expect(screen.getByTestId('session-exercise-0-skipped')).toHaveTextContent(
      'Pulado nesta sessão.',
    );
    expect(within(screen.getByTestId('session-exercise-1')).getByTestId('set-editor')).toBeTruthy();
    expect(app.session().exercises[0]!.skipped).toBe(true);

    await tap('session-exercise-0-unskip');
    expect(screen.queryByTestId('session-exercise-0-skipped')).toBeNull();
    expect(within(screen.getByTestId('session-exercise-0')).getByTestId('set-editor')).toBeTruthy();
    expect(app.session().exercises[0]!.skipped).toBe(false);
  });

  it('EXE-14: pular o último que faltava encerra o descanso e o aviso', async () => {
    const app = await open();
    for (let i = 0; i < 3; i++) await doSet();
    await tap('set-done');
    expect(screen.getByTestId('session-rest')).toBeTruthy();
    const [scheduled] = [...app.calls.scheduled.keys()].slice(-1);
    await tap('session-exercise-1-skip');
    expect(screen.queryByTestId('session-rest')).toBeNull();
    expect(app.calls.cancelled).toContain(scheduled);
    expect(screen.getByTestId('session-all-done')).toHaveTextContent(
      'Não falta nada na vez: o resto foi pulado.',
    );
  });

  it('EXE-14: exercício com todas as séries feitas não tem "Pular"', async () => {
    await open();
    for (let i = 0; i < 3; i++) await doSet();
    expect(screen.queryByTestId('session-exercise-0-skip')).toBeNull();
    expect(screen.getByTestId('session-exercise-1-skip')).toBeTruthy();
  });
});

describe('trocar exercício (decisão 119)', () => {
  it('EXE-14: "Trocar" só aparece em exercício ainda sem série feita (decisão 119)', async () => {
    await open();
    expect(screen.getByTestId('session-exercise-0-swap')).toBeTruthy();
    await tap('set-warmup');
    expect(screen.queryByTestId('session-exercise-0-swap')).toBeNull();
    expect(screen.getByTestId('session-exercise-1-swap')).toBeTruthy();
  });

  it('EXE-14: a sugestão só troca com "Usar este"; o plano não muda (decisão 119)', async () => {
    const app = await open();
    const before = app.dayA();
    await tap('session-exercise-1-swap');
    expect(screen.getByTestId('session-swap-name')).toHaveTextContent(/^Trocar por .+\?$/);
    await tap('session-swap-cancel');
    expect(app.session().exercises[1]!.exerciseId).toBe(PUSH_UP.id);

    await tap('session-exercise-1-swap');
    const chosen = (screen.getByTestId('session-swap-name').props.children as string).replace(
      /^Trocar por (.+)\?$/,
      '$1',
    );
    await tap('session-swap-apply');
    const swapped = app.session().exercises[1]!;
    expect(swapped.exerciseNameSnapshot).toBe(chosen);
    expect(swapped.exerciseId).not.toBe(PUSH_UP.id);
    expect(swapped.prescription.origin).toBe('swapped');
    expect(screen.getByTestId('session-exercise-1')).toHaveTextContent(new RegExp(chosen));
    expect(app.dayA()).toEqual(before);
  });

  it('EXE-14: as sugestões vêm do ambiente copiado para a sessão, do mesmo padrão (decisão 119)', async () => {
    const app = await open({ elsewhere: true });
    const copy = environmentFromSnapshot(app.session().environmentSnapshot)!;
    const home = app.environments().get(app.ids.home)!;
    const possible = new Set(
      availableExercises(domainCatalog, {
        space: home.space as 'small' | 'normal',
        allowsImpact: home.allowsImpact,
        equipment: copy.equipment,
      }).map((e) => e.name),
    );
    await tap('session-exercise-0-swap');
    for (let draw = 0; draw < 8; draw++) {
      const name = (screen.getByTestId('session-swap-name').props.children as string).replace(
        /^Trocar por (.+)\?$/,
        '$1',
      );
      const exercise = domainCatalog.exercises.find((e) => e.name === name)!;
      expect(possible.has(name)).toBe(true);
      expect(exercise.movementPattern).toBe(PUSH_UP.movementPattern);
      await tap('session-swap-next');
    }
  });
});

describe('ajustar e adicionar (decisão 118)', () => {
  it('EXE-08: "Ajustar" muda séries, faixa, carga e descanso só na sessão', async () => {
    const app = await open();
    const before = app.dayA();
    await tap('session-exercise-0-adjust');
    expect(value('session-edit-sets')).toBe('3');
    expect(value('session-edit-load')).toBe('40');
    expect(screen.queryByTestId('session-edit-seconds-min')).toBeNull();
    await type('session-edit-sets', '4');
    await type('session-edit-reps-min', '6');
    await type('session-edit-reps-max', '10');
    await type('session-edit-load', '42,5');
    await type('session-edit-rest', '120');
    await tap('session-edit-save');
    expect(app.session().exercises[0]!.prescription).toMatchObject({
      sets: 4,
      repsMin: 6,
      repsMax: 10,
      targetLoadKg: 42.5,
      restSeconds: 120,
      origin: 'plan',
    });
    expect(screen.getByTestId('session-exercise-0-count')).toHaveTextContent('0 de 4 séries');
    expect(screen.getByTestId('session-exercise-0-prescription')).toHaveTextContent(
      '4 × 6–10, 42,5 kg',
    );
    expect(app.dayA()).toEqual(before);
  });

  it('EXE-08: "Ajustar" com valor fora do limite não salva', async () => {
    const app = await open();
    await tap('session-exercise-0-adjust');
    await type('session-edit-sets', '0');
    await tap('session-edit-save');
    expect(screen.getByTestId('session-edit-sets')).toBeTruthy();
    expect(screen.getByText(PRESCRIPTION_MESSAGES.sets)).toBeTruthy();
    expect(app.session().exercises[0]!.prescription.sets).toBe(3);
    await tap('session-edit-cancel');
    expect(screen.getByTestId('session-exercise-0-count')).toHaveTextContent('0 de 3 séries');
  });

  it('EXE-14: "Adicionar exercício" mostra só o que dá para fazer na sessão e entra no fim', async () => {
    const app = await open();
    const before = app.dayA();
    await tap('session-add');
    expect(screen.getByTestId('session-add-where')).toHaveTextContent(
      /^Só aparecem exercícios possíveis em Academia/,
    );
    expect(screen.queryByTestId(`session-add-${KB_DEADLIFT.id}`)).toBeNull();
    await tap(`session-add-${BODYWEIGHT_SQUAT.id}`);
    const added = app.session().exercises[2]!;
    expect(added).toMatchObject({
      exerciseId: BODYWEIGHT_SQUAT.id,
      workoutExerciseId: null,
      prescription: { origin: 'added' },
    });
    expect(screen.getByTestId('session-exercise-2')).toHaveTextContent(
      new RegExp(BODYWEIGHT_SQUAT.name),
    );
    expect(app.dayA()).toEqual(before);
  });
});

describe('corrigir séries (EXE-14)', () => {
  it('EXE-14: "Corrigir" abre a série feita, salva o valor novo e recusa o inválido', async () => {
    const app = await open();
    await doSet();
    const [set] = app.session().exercises[0]!.sets;
    expect(screen.getByTestId(`session-set-${set!.id}`)).toHaveTextContent(
      'Série 1: 8 repetições, 40 kg',
    );
    await tap(`session-set-${set!.id}-edit`);
    expect(value('set-edit-reps')).toBe('8');
    expect(value('set-edit-loadKg')).toBe('40');
    await type('set-edit-reps', '');
    await tap('set-edit-save');
    expect(screen.getByTestId('set-edit-error')).toHaveTextContent('Preencha as repetições.');
    await tap('set-edit-reps-plus');
    await tap('set-edit-reps-plus');
    await tap('set-edit-save');
    expect(screen.queryByTestId('set-edit')).toBeNull();
    expect(screen.getByTestId(`session-set-${set!.id}`)).toHaveTextContent(
      'Série 1: 2 repetições, 40 kg',
    );
    expect(app.session().exercises[0]!.sets[0]).toMatchObject({ id: set!.id, reps: 2 });
    expect(app.session().exercises[0]!.sets).toHaveLength(1);
  });

  it('EXE-14: cancelar a correção deixa a série como estava', async () => {
    const app = await open();
    await doSet();
    const [set] = app.session().exercises[0]!.sets;
    await tap(`session-set-${set!.id}-edit`);
    await type('set-edit-reps', '12');
    await tap('set-edit-cancel');
    expect(app.session().exercises[0]!.sets[0]!.reps).toBe(8);
  });
});

describe('esforço e dor (decisão 116)', () => {
  it('EXE-21: aparecem ao terminar as séries do exercício, opcionais, e dá para mudar', async () => {
    const app = await open();
    await doSet();
    await doSet();
    expect(screen.queryByTestId('session-exercise-0-effort')).toBeNull();
    await doSet();
    expect(screen.getByTestId('session-exercise-0-effort')).toBeTruthy();
    expect(app.session().exercises[0]).toMatchObject({ effort: null, hadPain: false });

    await tap('session-exercise-0-effort-right');
    expect(screen.getByRole('radio', { name: 'Ideal' })).toBeChecked();
    expect(app.session().exercises[0]!.effort).toBe('right');
    await tap('session-exercise-0-effort-hard');
    expect(screen.getByRole('radio', { name: 'Pesado' })).toBeChecked();
    expect(screen.getByRole('radio', { name: 'Ideal' })).not.toBeChecked();
    expect(app.session().exercises[0]!.effort).toBe('hard');
    await tap('session-exercise-0-effort-hard');
    expect(app.session().exercises[0]!.effort).toBeNull();

    await tap('session-exercise-0-pain-pain');
    expect(screen.getByRole('checkbox', { name: 'Senti dor' })).toBeChecked();
    expect(app.session().exercises[0]!.hadPain).toBe(true);
    await tap('session-exercise-0-pain-pain');
    expect(app.session().exercises[0]!.hadPain).toBe(false);
  });
});

describe('concluir (decisões 118 e 136)', () => {
  it('EXE-08: sem mudanças, concluir avisa o que falta, conclui, abre o resumo e "Fechar" volta para Hoje', async () => {
    const app = await open();
    const before = app.dayA();
    await doSet();
    await tap('session-finish');
    expect(screen.getByTestId('session-finish-missing')).toHaveTextContent(
      'Faltam 4 séries. Elas ficam sem registro.',
    );
    expect(screen.queryByTestId('session-changes')).toBeNull();
    await tap('session-finish-confirm');
    expect(app.session().status).toBe('completed');
    expect(app.dayA()).toEqual(before);
    expect(screen.getByTestId('summary-workout')).toHaveTextContent('Treino A');
    await tap('summary-close');
    expect(screen.getByTestId('next-workout-name')).toHaveTextContent('Treino B');
  });

  it('EXE-08: "Voltar ao treino" não conclui nada', async () => {
    const app = await open();
    await tap('session-finish');
    await tap('session-finish-cancel');
    expect(app.session().status).toBe('in_progress');
    expect(screen.getByTestId('set-editor')).toBeTruthy();
  });

  it('EXE-08: a confirmação lista as mudanças; sem "Atualizar o treino", o plano fica igual', async () => {
    const app = await open();
    const before = app.dayA();
    await tap('session-exercise-0-adjust');
    await type('session-edit-sets', '4');
    await tap('session-edit-save');
    await tap('session-add');
    await tap(`session-add-${BODYWEIGHT_SQUAT.id}`);
    await tap('session-finish');
    expect(screen.getByTestId('session-change-0')).toHaveTextContent(
      `• ${SQUAT.name}: séries (4 × 8–12, 40 kg, descanso de 1 min 30 s)`,
    );
    expect(screen.getByTestId('session-change-1')).toHaveTextContent(
      new RegExp(`^• Adicionar ${BODYWEIGHT_SQUAT.name} \\(`),
    );
    await tap('session-finish-only');
    expect(app.session().status).toBe('completed');
    expect(app.dayA()).toEqual(before);
  });

  it('EXE-08: "Atualizar o treino e concluir" grava as mudanças no plano', async () => {
    const app = await open();
    await tap('session-exercise-0-adjust');
    await type('session-edit-sets', '4');
    await tap('session-edit-save');
    await tap('session-add');
    await tap(`session-add-${BODYWEIGHT_SQUAT.id}`);
    await tap('session-finish');
    await tap('session-finish-update');
    expect(app.session().status).toBe('completed');
    expect(app.dayA().map((e) => [e.exerciseId, e.sets])).toEqual([
      [SQUAT.id, 4],
      [PUSH_UP.id, 2],
      [BODYWEIGHT_SQUAT.id, expect.any(Number)],
    ]);
    await tap('summary-close');
    expect(screen.getByTestId('next-workout-name')).toHaveTextContent('Treino B');
  });

  it('EXE-08: exercício pulado não entra na lista', async () => {
    await open();
    await tap('session-exercise-0-adjust');
    await type('session-edit-sets', '4');
    await tap('session-edit-save');
    await tap('session-exercise-0-skip');
    await tap('session-finish');
    expect(screen.queryByTestId('session-changes')).toBeNull();
    expect(screen.getByTestId('session-finish-confirm')).toBeTruthy();
  });

  it('EXE-08: toque duplo em "Atualizar o treino e concluir" leva ao plano uma vez só', async () => {
    const app = await open();
    await tap('session-add');
    await tap(`session-add-${BODYWEIGHT_SQUAT.id}`);
    await tap('session-finish');
    await pressTwiceAtOnce(screen.getByTestId('session-finish-update'));
    await settle();
    expect(app.dayA().filter((e) => e.exerciseId === BODYWEIGHT_SQUAT.id)).toHaveLength(1);
    expect(app.session().status).toBe('completed');
    expect(screen.queryByTestId('session-finish-error')).toBeNull();
  });

  it('EXE-06: em outro lugar, o que não dá para fazer no ambiente do treino fica fora, explicado', async () => {
    const app = await open({ elsewhere: true });
    await tap('session-add');
    await tap(`session-add-${KB_DEADLIFT.id}`);
    await tap('session-finish');
    expect(screen.queryByTestId('session-changes')).toBeNull();
    expect(screen.getByTestId('session-blocked-0')).toHaveTextContent(
      `${KB_DEADLIFT.name} fica só nesta sessão: não dá para fazer em Academia.`,
    );
    await tap('session-finish-confirm');
    expect(app.dayA().map((e) => e.exerciseId)).toEqual([SQUAT.id, PUSH_UP.id]);
  });

  it('EXE-12: concluir durante o descanso cancela o aviso pendente (decisão 114)', async () => {
    const app = await open();
    await tap('set-done');
    const [scheduled] = [...app.calls.scheduled.keys()];
    await tap('session-finish');
    await tap('session-finish-confirm');
    expect(app.calls.cancelled).toContain(scheduled);
  });

  it('SIN-09: treino concluído em outro aparelho avisa e não grava nada', async () => {
    const app = await open();
    await tap('session-finish');
    app.sessions().finish(app.sessionId);
    const finishedAt = app.session().finishedAt;
    await tap('session-finish-confirm');
    expect(screen.getByTestId('session-finish-error')).toHaveTextContent(
      'Este treino já terminou em outro aparelho. Volte para Hoje.',
    );
    expect(app.session().finishedAt).toBe(finishedAt);
  });
});

describe('descartar (decisão 111)', () => {
  it('EXE-23: descartar pede confirmação; "Manter" não muda nada', async () => {
    const app = await open();
    await tap('session-discard');
    expect(screen.getByTestId('session-discard-question')).toHaveTextContent(
      'Descartar este treino? As séries ficam guardadas, mas ele não conta como feito.',
    );
    await tap('session-discard-cancel');
    expect(app.session().status).toBe('in_progress');
  });

  it('EXE-23: descartar deixa a sessão abandonada com as séries, cancela o aviso e volta para Hoje', async () => {
    const app = await open();
    await tap('set-done');
    const [scheduled] = [...app.calls.scheduled.keys()];
    await tap('session-discard');
    await tap('session-discard-confirm');
    expect(app.session().status).toBe('abandoned');
    expect(app.session().exercises[0]!.sets).toHaveLength(1);
    expect(app.calls.cancelled).toContain(scheduled);
    expect(screen.getByTestId('next-workout-name')).toHaveTextContent('Treino A');
  });
});
