import {
  domainCatalog,
  environmentTemplates,
  equipmentBySlug,
} from '../../../tests/builders/domain';
import { environmentSummary } from './summary';
import {
  applyTemplate,
  chooseType,
  editName,
  EMPTY_ENVIRONMENT_FORM,
  ENVIRONMENT_MESSAGES,
  formatLoadList,
  formFromEnvironment,
  ImprovisedNeedsConfirmation,
  markCategory,
  markItem,
  matchesSearch,
  parseLoad,
  parseLoadList,
  setItemDetails,
  suggestedQuantity,
  toDomainEnvironment,
  toEnvironmentInput,
  unmarkCategory,
  unmarkItem,
  validateEnvironmentForm,
} from './form';

const template = (slug: string) => environmentTemplates.find((t) => t.slug === slug)!;
const CONFIRMED = '2027-03-10T12:00:00.000Z';
const slugsOf = (items: Record<string, unknown>) =>
  Object.keys(items)
    .map((id) => domainCatalog.equipment.find((e) => e.id === id)!.slug)
    .sort();

describe('formulário do ambiente', () => {
  it('ONB-11: o nome vem do tipo e acompanha a troca até ser editado (decisão 72)', () => {
    let form = chooseType(EMPTY_ENVIRONMENT_FORM, 'home');
    expect(form.name).toBe('Casa');
    form = chooseType(form, 'gym');
    expect(form.name).toBe('Academia');
    form = editName(form, 'Academia do prédio');
    form = chooseType(form, 'condo');
    expect(form).toMatchObject({ type: 'condo', name: 'Academia do prédio' });
  });

  it('AMB-11: o modelo preenche a lista e o tipo, e a pessoa corrige depois', () => {
    let form = applyTemplate(EMPTY_ENVIRONMENT_FORM, template('partial-gym'), domainCatalog);
    expect(form).toMatchObject({ type: 'gym', name: 'Academia', templateSlug: 'partial-gym' });
    expect(Object.keys(form.items)).toHaveLength(template('partial-gym').equipment.length);
    const dumbbells = equipmentBySlug('dumbbells').id;
    expect(form.items[dumbbells]!.quantity).toBe(2);
    form = unmarkItem(form, dumbbells);
    form = markItem(form, equipmentBySlug('kettlebell'), domainCatalog);
    expect(form.items[dumbbells]).toBeUndefined();
    expect(form.items[equipmentBySlug('kettlebell').id]).toBeDefined();
  });

  it('AMB-11: trocar de modelo troca a lista inteira; o tipo escolhido antes fica', () => {
    let form = chooseType(EMPTY_ENVIRONMENT_FORM, 'condo');
    form = applyTemplate(form, template('full-gym'), domainCatalog);
    form = applyTemplate(form, template('body-and-mat'), domainCatalog);
    expect(slugsOf(form.items)).toEqual(['mat']);
    expect(form.type).toBe('condo');
    expect(applyTemplate(form, template('body-only'), domainCatalog).items).toEqual({});
  });

  it('AMB-12: nenhum modelo marca objeto improvisado', () => {
    for (const t of environmentTemplates) {
      const form = applyTemplate(EMPTY_ENVIRONMENT_FORM, t, domainCatalog);
      const improvised = Object.keys(form.items).filter(
        (id) => domainCatalog.equipment.find((e) => e.id === id)!.isImprovised,
      );
      expect(improvised).toEqual([]);
    }
  });

  it('ONB-06: objeto improvisado só entra com a confirmação de segurança', () => {
    const chair = equipmentBySlug('chair');
    expect(() => markItem(EMPTY_ENVIRONMENT_FORM, chair, domainCatalog)).toThrow(
      ImprovisedNeedsConfirmation,
    );
    const form = markItem(EMPTY_ENVIRONMENT_FORM, chair, domainCatalog, CONFIRMED);
    expect(form.items[chair.id]!.safetyConfirmedAt).toBe(CONFIRMED);
    expect(toDomainEnvironment(form).equipment[0]).toMatchObject({ safetyConfirmed: true });
  });

  it('ONB-06: equipamento comum não guarda data de confirmação', () => {
    const form = markItem(EMPTY_ENVIRONMENT_FORM, equipmentBySlug('mat'), domainCatalog, CONFIRMED);
    expect(form.items[equipmentBySlug('mat').id]!.safetyConfirmedAt).toBeNull();
  });

  it('ONB-12: "marcar todos" deixa de fora os improvisados; desmarcar tira todos (decisão 81)', () => {
    const { equipment } = domainCatalog;
    let form = markCategory(EMPTY_ENVIRONMENT_FORM, equipment, 'household', domainCatalog);
    expect(form.items).toEqual({});
    form = markCategory(form, equipment, 'free_weights', domainCatalog);
    expect(slugsOf(form.items)).toEqual(['barbell', 'dumbbells', 'ez-bar', 'kettlebell']);
    form = markItem(form, equipmentBySlug('towel'), domainCatalog, CONFIRMED);
    form = unmarkCategory(form, equipment, 'household');
    expect(slugsOf(form.items)).toEqual(['barbell', 'dumbbells', 'ez-bar', 'kettlebell']);
    form = unmarkCategory(form, equipment, 'free_weights');
    expect(form.items).toEqual({});
  });

  it('ONB-12: marcar o que já está marcado mantém os detalhes', () => {
    const dumbbells = equipmentBySlug('dumbbells');
    let form = markItem(EMPTY_ENVIRONMENT_FORM, dumbbells, domainCatalog);
    form = setItemDetails(form, dumbbells.id, { availableLoadsKg: [2, 4] });
    form = markCategory(form, domainCatalog.equipment, 'free_weights', domainCatalog);
    expect(form.items[dumbbells.id]!.availableLoadsKg).toEqual([2, 4]);
  });

  it('ONB-14: a quantidade marcada é a que algum exercício exige (decisão 82)', () => {
    expect(suggestedQuantity(equipmentBySlug('dumbbells').id, domainCatalog)).toBe(2);
    expect(suggestedQuantity(equipmentBySlug('kettlebell').id, domainCatalog)).toBe(2);
    expect(suggestedQuantity(equipmentBySlug('barbell').id, domainCatalog)).toBe(1);
    const form = markItem(EMPTY_ENVIRONMENT_FORM, equipmentBySlug('dumbbells'), domainCatalog);
    expect(form.items[equipmentBySlug('dumbbells').id]!.quantity).toBe(2);
  });

  it('AMB-14: o resumo muda a cada item marcado', () => {
    const empty = environmentSummary(domainCatalog, toDomainEnvironment(EMPTY_ENVIRONMENT_FORM));
    const form = markItem(EMPTY_ENVIRONMENT_FORM, equipmentBySlug('pull-up-bar'), domainCatalog);
    const withBar = environmentSummary(domainCatalog, toDomainEnvironment(form));
    expect(withBar.availableCount).toBeGreaterThan(empty.availableCount);
  });

  it('ONB-11: tipo e nome são obrigatórios; nome até 60 caracteres; lista vazia vale', () => {
    expect(validateEnvironmentForm(EMPTY_ENVIRONMENT_FORM)).toEqual({
      type: ENVIRONMENT_MESSAGES.typeRequired,
      name: ENVIRONMENT_MESSAGES.nameRequired,
    });
    const home = chooseType(EMPTY_ENVIRONMENT_FORM, 'home');
    expect(validateEnvironmentForm(home)).toEqual({});
    expect(validateEnvironmentForm(editName(home, 'a'.repeat(60)))).toEqual({});
    expect(validateEnvironmentForm(editName(home, 'a'.repeat(61)))).toEqual({
      name: ENVIRONMENT_MESSAGES.nameTooLong,
    });
    expect(validateEnvironmentForm(editName(home, '   '))).toEqual({
      name: ENVIRONMENT_MESSAGES.nameRequired,
    });
  });

  it('ONB-13: peso disponível acima da carga máxima é recusado', () => {
    const dumbbells = equipmentBySlug('dumbbells');
    let form = markItem(chooseType(EMPTY_ENVIRONMENT_FORM, 'home'), dumbbells, domainCatalog);
    form = setItemDetails(form, dumbbells.id, { availableLoadsKg: [2, 12], maxLoadKg: 10 });
    expect(validateEnvironmentForm(form)).toEqual({ loads: ENVIRONMENT_MESSAGES.loadAboveMax });
    form = setItemDetails(form, dumbbells.id, { maxLoadKg: 12 });
    expect(validateEnvironmentForm(form)).toEqual({});
  });

  it('ONB-11: vai para o repositório e volta para editar sem perder nada', () => {
    const chair = equipmentBySlug('chair');
    let form = chooseType(EMPTY_ENVIRONMENT_FORM, 'home');
    form = editName(form, '  Casa da praia  ');
    form = markItem(form, chair, domainCatalog, CONFIRMED);
    form = { ...form, space: 'small', allowsImpact: false };
    const input = toEnvironmentInput(form);
    expect(input).toEqual({
      name: 'Casa da praia',
      type: 'home',
      space: 'small',
      allowsImpact: false,
      equipment: [
        {
          equipmentId: chair.id,
          quantity: 1,
          availableLoadsKg: null,
          loadStepKg: null,
          maxLoadKg: null,
          safetyConfirmedAt: CONFIRMED,
        },
      ],
    });
    expect(formFromEnvironment(input)).toEqual({
      ...form,
      name: 'Casa da praia',
      templateSlug: null,
      nameEdited: true,
    });
    expect(() => toEnvironmentInput(EMPTY_ENVIRONMENT_FORM)).toThrow();
  });
});

describe('pesos digitados (decisão 83)', () => {
  it.each([
    ['2; 4; 6,5', [2, 4, 6.5]],
    ['2, 4, 6,5', [2, 4, 6.5]],
    ['2 4 6.5', [2, 4, 6.5]],
    ['10;2;2', [2, 10]],
    ['', null],
    ['   ', null],
  ])('ONB-13: %j vira %j', (text, expected) => {
    expect(parseLoadList(text)).toEqual(expected);
  });

  it.each(['2,4,6', 'dois', '0', '-2', '2,555', '10000'])('ONB-13: %j é recusado', (text) => {
    expect(parseLoadList(text)).toBeUndefined();
  });

  it('ONB-13: no máximo 100 pesos', () => {
    const hundred = Array.from({ length: 100 }, (_, i) => String(i + 1)).join('; ');
    expect(parseLoadList(hundred)).toHaveLength(100);
    expect(parseLoadList(`${hundred}; 101`)).toBeUndefined();
  });

  it('ONB-13: um peso só, com vírgula; vazio é sem detalhe', () => {
    expect(parseLoad('2,5')).toBe(2.5);
    expect(parseLoad('')).toBeNull();
    expect(parseLoad('2; 4')).toBeUndefined();
    expect(parseLoad('abc')).toBeUndefined();
  });

  it('ONB-13: volta para o texto da tela', () => {
    expect(formatLoadList([2, 4, 6.5])).toBe('2; 4; 6,5');
    expect(formatLoadList(null)).toBe('');
  });
});

describe('busca', () => {
  it('ONB-12: acha sem diferenciar acentos nem maiúsculas', () => {
    expect(matchesSearch('Elíptico', 'eliptico')).toBe(true);
    expect(matchesSearch('Barra fixa baixa', 'FIXA')).toBe(true);
    expect(matchesSearch('Halteres', ' halt ')).toBe(true);
    expect(matchesSearch('Halteres', 'barra')).toBe(false);
  });
});
