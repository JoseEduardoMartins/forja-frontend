import {
  buildEnvironment,
  buildExercise,
  domainCatalog,
  equipmentBySlug,
  exerciseBySlug,
  item,
} from '../../../tests/builders/domain';
import {
  availableExercises,
  hasEquipmentFor,
  missingMat,
  unavailability,
  usableEquipment,
} from './availability';

const usable = (...items: ReturnType<typeof item>[]) =>
  usableEquipment(buildEnvironment(items), domainCatalog.equipment);
const can = (slug: string, ...items: ReturnType<typeof item>[]) =>
  hasEquipmentFor(exerciseBySlug(slug), usable(...items));

describe('disponibilidade por equipamento', () => {
  it('AMB-01: mesmo grupo exige todos os itens: halteres sem banco não liberam o supino com halteres', () => {
    expect(can('dumbbell-bench-press', item('dumbbells', { quantity: 2 }))).toBe(false);
    expect(can('dumbbell-bench-press', item('flat-bench'))).toBe(false);
    expect(
      can('dumbbell-bench-press', item('dumbbells', { quantity: 2 }), item('flat-bench')),
    ).toBe(true);
  });

  it.each([['suspension-trainer'], ['low-bar'], ['smith-machine']])(
    'AMB-02: grupos diferentes são alternativas: %s libera a remada invertida',
    (slug) => {
      expect(can('inverted-row', item(slug))).toBe(true);
    },
  );

  it('AMB-02: sem nenhuma das alternativas, a remada invertida fica indisponível', () => {
    expect(can('inverted-row', item('dumbbells', { quantity: 2 }), item('flat-bench'))).toBe(false);
  });

  it('AMB-03: sem requisitos, só corpo e chão: disponível no ambiente vazio', () => {
    const bodyweight = buildExercise({ equipmentOptions: [] });
    expect(hasEquipmentFor(bodyweight, usable())).toBe(true);
    expect(unavailability(bodyweight, buildEnvironment(), usable())).toBeNull();
  });

  it.each([
    [1, false],
    [2, true],
    [3, true],
  ])('AMB-04: precisa de 2 halteres; com %s, disponível = %s', (quantity, ok) => {
    expect(can('dumbbell-bent-over-row', item('dumbbells', { quantity }))).toBe(ok);
  });

  it('AMB-04: quantidade zero não conta como marcado', () => {
    expect(can('band-row', item('resistance-band', { quantity: 0 }))).toBe(false);
  });

  it('AMB-06: objeto improvisado só conta marcado e confirmado como seguro', () => {
    expect(can('inverted-row', item('sturdy-table'))).toBe(false);
    expect(can('inverted-row', item('sturdy-table', { safetyConfirmed: true }))).toBe(true);
    expect(can('backpack-row', item('backpack'))).toBe(false);
  });

  it('AMB-06: equipamento comum não precisa de confirmação', () => {
    expect(can('band-row', item('resistance-band'))).toBe(true);
  });
});

describe('espaço, impacto e colchonete', () => {
  const jump = buildExercise({ impact: 'high', spaceRequired: 'small' });
  const run = buildExercise({ impact: 'low', spaceRequired: 'normal' });
  const medium = buildExercise({ impact: 'medium' });

  it('AMB-07: sem poder saltar ou fazer barulho, nenhum exercício de alto impacto', () => {
    const quiet = buildEnvironment([], { allowsImpact: false });
    expect(unavailability(jump, quiet, usable())).toBe('impact');
    expect(unavailability(medium, quiet, usable())).toBeNull();
    expect(availableExercises(domainCatalog, quiet).some((e) => e.impact === 'high')).toBe(false);
  });

  it('AMB-07: espaço pequeno elimina o que precisa de espaço normal', () => {
    const small = buildEnvironment([], { space: 'small' });
    expect(unavailability(run, small, usable())).toBe('space');
    expect(unavailability(run, buildEnvironment(), usable())).toBeNull();
    expect(availableExercises(domainCatalog, small).some((e) => e.spaceRequired === 'normal')).toBe(
      false,
    );
  });

  it('AMB-07: espaço pequeno mantém o que cabe em espaço pequeno', () => {
    const small = buildEnvironment([], { space: 'small' });
    const plank = buildExercise({ impact: 'low', spaceRequired: 'small' });
    expect(unavailability(plank, small, usable())).toBeNull();
    expect(availableExercises(domainCatalog, small).length).toBeGreaterThan(0);
  });

  it('AMB-05: a falta de colchonete não elimina o exercício deitado ou ajoelhado, só o marca', () => {
    const kneePushUp = exerciseBySlug('knee-push-up');
    expect(kneePushUp.prefersMat).toBe(true);
    expect(availableExercises(domainCatalog, buildEnvironment())).toContainEqual(kneePushUp);
    expect(missingMat(kneePushUp, usable(), domainCatalog.equipment)).toBe(true);
    expect(missingMat(kneePushUp, usable(item('mat')), domainCatalog.equipment)).toBe(false);
    expect(missingMat(exerciseBySlug('inverted-row'), usable(), domainCatalog.equipment)).toBe(
      false,
    );
  });

  it('AMB-05: o colchonete é achado pelo slug, não pela posição na lista de equipamentos', () => {
    const kneePushUp = exerciseBySlug('knee-push-up');
    const reversed = [...domainCatalog.equipment].reverse();
    const withoutMat = usable(item(reversed[0]!.slug));
    expect(reversed[0]!.slug).not.toBe('mat');
    expect(missingMat(kneePushUp, withoutMat, reversed)).toBe(true);
    expect(missingMat(kneePushUp, usable(item('mat')), reversed)).toBe(false);
  });

  it('AMB-03: no ambiente vazio, só aparecem exercícios sem requisitos', () => {
    const available = availableExercises(domainCatalog, buildEnvironment());
    expect(available.length).toBeGreaterThanOrEqual(40);
    expect(available.every((e) => e.equipmentOptions.length === 0)).toBe(true);
    expect(equipmentBySlug('mat').isImprovised).toBe(false);
  });
});
