import {
  buildEnvironment,
  domainCatalog,
  equipmentBySlug,
  exerciseBySlug,
  item,
  templateEnvironment,
} from '../../../tests/builders/domain';
import { buildGeneratorInput } from '../../../tests/builders/generator';
import { availableExercises } from '../environment/availability';
import { prescribe } from '../generator/prescription';
import { swapExercise } from '../generator/swap';
import {
  addableExercises,
  improvisedInUse,
  improvisedWarning,
  roleFor,
  startingPrescription,
} from './items';

const chair = (confirmed: boolean) => item('chair', { safetyConfirmed: confirmed });

describe('adicionar exercício ao treino (decisão 91)', () => {
  it('TRN-17: só oferece o que é possível no ambiente do dia, sem os bloqueados, em ordem alfabética', () => {
    const environment = buildEnvironment([item('mat')]);
    const blocked = exerciseBySlug('push-up').id;
    const offered = addableExercises(domainCatalog, environment, {
      blockedIds: [blocked],
      limitations: [],
    });
    const possible = availableExercises(domainCatalog, environment).map((e) => e.id);
    expect(offered.map((e) => e.id).sort()).toEqual(possible.filter((id) => id !== blocked).sort());
    expect(offered.map((e) => e.id)).not.toContain(exerciseBySlug('barbell-back-squat').id);
    const names = offered.map((e) => e.name);
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b, 'pt-BR')));
  });

  it('TRN-17: dia sem ambiente oferece todos os não bloqueados', () => {
    const offered = addableExercises(domainCatalog, null, { blockedIds: [], limitations: [] });
    expect(offered).toHaveLength(domainCatalog.exercises.length);
  });

  it('TRN-20: esconde os contraindicados para as limitações da pessoa (decisão 100)', () => {
    const environment = buildEnvironment([item('mat')]);
    const offered = addableExercises(domainCatalog, environment, {
      blockedIds: [],
      limitations: ['wrist'],
    });
    const possible = availableExercises(domainCatalog, environment);
    expect(offered.map((e) => e.id)).not.toContain(exerciseBySlug('push-up').id);
    expect(offered.some((e) => e.contraindications.includes('wrist'))).toBe(false);
    expect(offered.map((e) => e.id).sort()).toEqual(
      possible
        .filter((e) => !e.contraindications.includes('wrist'))
        .map((e) => e.id)
        .sort(),
    );
  });

  it('TRN-18: o exercício adicionado recebe a prescrição do gerador para o perfil e o papel', () => {
    const exercise = exerciseBySlug('goblet-squat');
    const input = buildGeneratorInput({ level: 'beginner', goal: 'strength' });
    const day = input.dayEnvironments[0]!;
    const { prescription } = startingPrescription(exercise, { input, day }, domainCatalog);
    expect(prescription).toMatchObject(prescribe(exercise, { ...input, role: 'main' }));
    expect(prescription.reps!.min).toBeGreaterThanOrEqual(8);
  });

  it('GER-22: o exercício adicionado traz a última carga do ambiente ou a orientação de começar leve', () => {
    const exercise = exerciseBySlug('goblet-squat');
    const input = buildGeneratorInput();
    const day = input.dayEnvironments[0]!;
    const empty = startingPrescription(exercise, { input, day }, domainCatalog);
    expect(empty.prescription.loadKg).toBeNull();
    expect(empty.loadHint).toMatch(/^Comece leve/);
  });

  it('TRN-18: sem perfil completo, usa os controles do catálogo com as faixas padrão (decisão 94)', () => {
    const plank = exerciseBySlug('plank');
    const pushUp = exerciseBySlug('push-up');
    expect(startingPrescription(pushUp, null, domainCatalog).prescription).toMatchObject({
      sets: 3,
      reps: pushUp.tracksReps ? { min: 8, max: 12 } : null,
      seconds: pushUp.tracksTime ? { min: 30, max: 60 } : null,
      loadKg: null,
      restSeconds: 60,
    });
    const timed = startingPrescription(plank, null, domainCatalog).prescription;
    expect(timed.seconds).toEqual({ min: 30, max: 60 });
    expect(timed.reps).toEqual(plank.tracksReps ? { min: 8, max: 12 } : null);
    expect(timed.loadMode).toBe(plank.tracksLoad ? plank.loadMode : null);
  });

  it.each([
    ['isolation', 'isolation'],
    ['cardio', 'cardio'],
    ['mobility', 'balance'],
    ['squat', 'main'],
    ['core', 'main'],
  ] as const)('TRN-18: padrão %s → papel %s', (pattern, role) => {
    expect(roleFor({ movementPattern: pattern })).toBe(role);
  });
});

describe('objeto da casa no exercício (AMB-16, decisão 97)', () => {
  it('AMB-16: o exercício que pode usar a cadeira confirmada mostra o alerta', () => {
    const environment = buildEnvironment([chair(true)]);
    const used = improvisedInUse(exerciseBySlug('bench-dip'), environment, domainCatalog.equipment);
    expect(used.map((e) => e.slug)).toEqual(['chair']);
    expect(improvisedWarning(used)).toBe(
      `Use ${equipmentBySlug('chair').name.toLowerCase()} só se estiver firme, estável e suportar o seu peso.`,
    );
  });

  it('AMB-16: cadeira não confirmada não conta, e exercício sem objeto da casa não tem alerta', () => {
    expect(
      improvisedInUse(
        exerciseBySlug('bench-dip'),
        buildEnvironment([chair(false)]),
        domainCatalog.equipment,
      ),
    ).toEqual([]);
    const withChair = buildEnvironment([chair(true), item('mat')]);
    const used = improvisedInUse(exerciseBySlug('push-up'), withChair, domainCatalog.equipment);
    expect(used).toEqual([]);
    expect(improvisedWarning(used)).toBeNull();
  });

  it('AMB-16: com banco e cadeira, o alerta aparece, porque a cadeira pode ser a escolhida', () => {
    const environment = buildEnvironment([chair(true), item('flat-bench')]);
    const used = improvisedInUse(exerciseBySlug('bench-dip'), environment, domainCatalog.equipment);
    expect(used.map((e) => e.slug)).toEqual(['chair']);
  });

  it('AMB-16: dois objetos da casa entram no mesmo alerta', () => {
    const text = improvisedWarning([{ name: 'Cadeira' }, { name: 'Mesa firme' }]);
    expect(text).toBe(
      'Use cadeira ou mesa firme só se estiver firme, estável e suportar o seu peso.',
    );
  });
});

describe('trocar exercício no plano gravado', () => {
  it('GER-28: a troca funciona com o plano gravado (só exercício e papel por dia)', () => {
    const environment = templateEnvironment('partial-gym');
    const input = buildGeneratorInput({ dayEnvironments: [{ id: 'gym', environment }] });
    const current = exerciseBySlug('goblet-squat');
    const result = swapExercise(
      { generationInput: input, days: [{ exercises: [{ exerciseId: current.id, role: 'main' }] }] },
      0,
      0,
      domainCatalog,
      'troca',
    );
    if (!result.ok) throw new Error(result.message);
    const chosen = domainCatalog.exercises.find((e) => e.id === result.exercise.exerciseId)!;
    expect(chosen.id).not.toBe(current.id);
    expect(chosen.movementPattern).toBe(current.movementPattern);
  });
});
