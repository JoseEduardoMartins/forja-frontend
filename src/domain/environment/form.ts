import type { Catalog, Environment, Equipment, EquipmentCategory } from '../types';
import type { EnvironmentTemplate } from './templates';
import { environmentFromTemplate } from './templates';

export type EnvironmentType = 'gym' | 'home' | 'condo' | 'outdoor' | 'other';

export const ENVIRONMENT_TYPES: readonly EnvironmentType[] = [
  'gym',
  'home',
  'condo',
  'outdoor',
  'other',
];

/** O nome sugerido vem do tipo e pode ser editado (decisão 72). */
export const ENVIRONMENT_TYPE_NAMES: Record<EnvironmentType, string> = {
  gym: 'Academia',
  home: 'Casa',
  condo: 'Condomínio',
  outdoor: 'Ao ar livre',
  other: 'Outro lugar',
};

/** Ordem das categorias na tela (continuação, 3.2). */
export const CATEGORY_ORDER: readonly EquipmentCategory[] = [
  'free_weights',
  'benches_racks',
  'machines',
  'cables',
  'bars',
  'bands_suspension',
  'floor',
  'cardio',
  'household',
];

/** Limites das colunas de `environment_equipment` e de `training_environments`. */
export const ENVIRONMENT_LIMITS = {
  name: { max: 60 },
  quantity: { min: 1, max: 50 },
  load: { above: 0, max: 9999.99, decimals: 2 },
  loads: { max: 100 },
} as const;

export type FormItem = {
  quantity: number;
  availableLoadsKg: number[] | null;
  loadStepKg: number | null;
  maxLoadKg: number | null;
  /** Objeto improvisado: quando foi confirmado como firme, estável e capaz de suportar o peso. */
  safetyConfirmedAt: string | null;
};

export type EnvironmentFormState = {
  type: EnvironmentType | null;
  name: string;
  /** Depois de editado à mão, trocar o tipo não muda mais o nome. */
  nameEdited: boolean;
  templateSlug: string | null;
  space: 'small' | 'normal';
  allowsImpact: boolean;
  items: Record<string, FormItem>;
};

export const EMPTY_ENVIRONMENT_FORM: EnvironmentFormState = {
  type: null,
  name: '',
  nameEdited: false,
  templateSlug: null,
  space: 'normal',
  allowsImpact: true,
  items: {},
};

export function chooseType(
  state: EnvironmentFormState,
  type: EnvironmentType,
): EnvironmentFormState {
  return {
    ...state,
    type,
    name: state.nameEdited ? state.name : ENVIRONMENT_TYPE_NAMES[type],
  };
}

export function editName(state: EnvironmentFormState, name: string): EnvironmentFormState {
  return { ...state, name, nameEdited: true };
}

const emptyDetails = { availableLoadsKg: null, loadStepKg: null, maxLoadKg: null };

/**
 * O modelo só preenche a lista, que a pessoa corrige depois (AMB-11). Trocar de modelo troca a
 * lista inteira; nunca entra objeto improvisado (AMB-12).
 */
export function applyTemplate(
  state: EnvironmentFormState,
  template: EnvironmentTemplate,
  catalog: Pick<Catalog, 'equipment'>,
): EnvironmentFormState {
  const filled = environmentFromTemplate(template, catalog);
  const items: Record<string, FormItem> = {};
  for (const item of filled.equipment) {
    items[item.equipmentId] = { quantity: item.quantity, ...emptyDetails, safetyConfirmedAt: null };
  }
  const typed = state.type ? state : chooseType(state, template.type);
  return { ...typed, templateSlug: template.slug, items };
}

/**
 * Quantas unidades marcar: o máximo que algum exercício do catálogo exige (um par de halteres, por
 * exemplo), ou 1 (decisão 82).
 */
export function suggestedQuantity(
  equipmentId: string,
  catalog: Pick<Catalog, 'exercises'>,
): number {
  let quantity = 1;
  for (const exercise of catalog.exercises) {
    for (const option of exercise.equipmentOptions) {
      for (const requirement of option) {
        if (requirement.equipmentId === equipmentId) {
          quantity = Math.max(quantity, requirement.minQuantity);
        }
      }
    }
  }
  return quantity;
}

export class ImprovisedNeedsConfirmation extends Error {
  constructor() {
    super('objeto improvisado só entra com a confirmação de segurança');
    this.name = 'ImprovisedNeedsConfirmation';
  }
}

/**
 * Marca um equipamento. Objeto improvisado só entra com a data da confirmação de segurança
 * (continuação, 3.2; AMB-06).
 */
export function markItem(
  state: EnvironmentFormState,
  equipment: Equipment,
  catalog: Pick<Catalog, 'exercises'>,
  safetyConfirmedAt: string | null = null,
): EnvironmentFormState {
  if (state.items[equipment.id]) return state;
  if (equipment.isImprovised && !safetyConfirmedAt) throw new ImprovisedNeedsConfirmation();
  const item: FormItem = {
    quantity: suggestedQuantity(equipment.id, catalog),
    ...emptyDetails,
    safetyConfirmedAt: equipment.isImprovised ? safetyConfirmedAt : null,
  };
  return { ...state, items: { ...state.items, [equipment.id]: item } };
}

export function unmarkItem(state: EnvironmentFormState, equipmentId: string): EnvironmentFormState {
  if (!state.items[equipmentId]) return state;
  const { [equipmentId]: _removed, ...items } = state.items;
  return { ...state, items };
}

/**
 * "Marcar todos" da categoria. Objetos improvisados ficam de fora: cada um pede a própria
 * confirmação (decisão 81).
 */
export function markCategory(
  state: EnvironmentFormState,
  equipment: readonly Equipment[],
  category: EquipmentCategory,
  catalog: Pick<Catalog, 'exercises'>,
): EnvironmentFormState {
  return equipment
    .filter((e) => e.category === category && !e.isImprovised)
    .reduce((acc, e) => markItem(acc, e, catalog), state);
}

export function unmarkCategory(
  state: EnvironmentFormState,
  equipment: readonly Equipment[],
  category: EquipmentCategory,
): EnvironmentFormState {
  return equipment
    .filter((e) => e.category === category)
    .reduce((acc, e) => unmarkItem(acc, e.id), state);
}

export function setItemDetails(
  state: EnvironmentFormState,
  equipmentId: string,
  patch: Partial<Pick<FormItem, 'quantity' | 'availableLoadsKg' | 'loadStepKg' | 'maxLoadKg'>>,
): EnvironmentFormState {
  const current = state.items[equipmentId];
  if (!current) return state;
  return { ...state, items: { ...state.items, [equipmentId]: { ...current, ...patch } } };
}

/** O ambiente no formato do domínio, para o resumo em tempo real (AMB-14). */
export function toDomainEnvironment(state: EnvironmentFormState): Environment {
  return {
    space: state.space,
    allowsImpact: state.allowsImpact,
    equipment: Object.entries(state.items).map(([equipmentId, item]) => ({
      equipmentId,
      quantity: item.quantity,
      availableLoadsKg: item.availableLoadsKg,
      loadStepKg: item.loadStepKg,
      maxLoadKg: item.maxLoadKg,
      safetyConfirmed: item.safetyConfirmedAt !== null,
    })),
  };
}

export const ENVIRONMENT_MESSAGES = {
  typeRequired: 'Escolha onde você treina.',
  nameRequired: 'Dê um nome ao ambiente.',
  nameTooLong: `Use até ${ENVIRONMENT_LIMITS.name.max} caracteres.`,
  loadAboveMax: 'Há peso disponível acima da carga máxima.',
} as const;

export type EnvironmentFormErrors = Partial<Record<'type' | 'name' | 'loads', string>>;

/** O que falta para gravar. A lista pode ficar vazia: chão e corpo estão sempre disponíveis. */
export function validateEnvironmentForm(state: EnvironmentFormState): EnvironmentFormErrors {
  const errors: EnvironmentFormErrors = {};
  if (!state.type) errors.type = ENVIRONMENT_MESSAGES.typeRequired;
  const name = state.name.trim();
  if (!name) errors.name = ENVIRONMENT_MESSAGES.nameRequired;
  else if (name.length > ENVIRONMENT_LIMITS.name.max)
    errors.name = ENVIRONMENT_MESSAGES.nameTooLong;
  const overMax = Object.values(state.items).some(
    (i) => i.maxLoadKg !== null && (i.availableLoadsKg ?? []).some((kg) => kg > i.maxLoadKg!),
  );
  if (overMax) errors.loads = ENVIRONMENT_MESSAGES.loadAboveMax;
  return errors;
}

/** O que o repositório grava: nome sem espaços nas pontas e a lista de equipamentos. */
export function toEnvironmentInput(state: EnvironmentFormState) {
  if (!state.type) throw new Error('ambiente sem tipo');
  return {
    name: state.name.trim(),
    type: state.type,
    space: state.space,
    allowsImpact: state.allowsImpact,
    equipment: Object.entries(state.items).map(([equipmentId, item]) => ({ equipmentId, ...item })),
  };
}

/** De volta para o formulário: um ambiente gravado (ou do rascunho) para editar. */
export function formFromEnvironment(saved: {
  templateSlug?: string | null;
  name: string;
  type: EnvironmentType;
  space?: 'small' | 'normal';
  allowsImpact?: boolean;
  equipment: ({ equipmentId: string } & Partial<FormItem>)[];
}): EnvironmentFormState {
  const items: Record<string, FormItem> = {};
  for (const e of saved.equipment) {
    items[e.equipmentId] = {
      quantity: e.quantity ?? 1,
      availableLoadsKg: e.availableLoadsKg ?? null,
      loadStepKg: e.loadStepKg ?? null,
      maxLoadKg: e.maxLoadKg ?? null,
      safetyConfirmedAt: e.safetyConfirmedAt ?? null,
    };
  }
  return {
    type: saved.type,
    name: saved.name,
    nameEdited: true,
    templateSlug: saved.templateSlug ?? null,
    space: saved.space ?? 'normal',
    allowsImpact: saved.allowsImpact ?? true,
    items,
  };
}

const DECIMAL = /^\d+(?:,\d{1,2}|\.\d{1,2})?$/;

/**
 * Lista de pesos digitada: itens separados por ponto e vírgula, espaço ou vírgula seguida de espaço;
 * a vírgula entre dígitos é a casa decimal (decisão 83). '2, 4, 6,5' → [2, 4, 6.5]. Vazio → `null`
 * (sem detalhe); algo que não é número → `undefined` (inválido).
 */
export function parseLoadList(text: string): number[] | null | undefined {
  const trimmed = text.trim();
  if (!trimmed) return null;
  const parts = trimmed.split(/;|,\s+|\s+/).filter(Boolean);
  const { load, loads } = ENVIRONMENT_LIMITS;
  if (parts.length > loads.max) return undefined;
  const values: number[] = [];
  for (const part of parts) {
    if (!DECIMAL.test(part)) return undefined;
    const kg = Number(part.replace(',', '.'));
    if (kg <= load.above || kg > load.max) return undefined;
    values.push(kg);
  }
  return [...new Set(values)].sort((a, b) => a - b);
}

/** Um peso só (menor aumento, carga máxima). Vazio → `null`; inválido → `undefined`. */
export function parseLoad(text: string): number | null | undefined {
  const list = parseLoadList(text);
  if (list === null) return null;
  if (list === undefined || list.length !== 1 || text.trim().split(/;|,\s+|\s+/).length > 1) {
    return undefined;
  }
  return list[0];
}

/** Pesos guardados → texto da tela: [2, 4, 6.5] → '2; 4; 6,5'. */
export function formatLoadList(loads: readonly number[] | null): string {
  return (loads ?? []).map((kg) => String(kg).replace('.', ',')).join('; ');
}

/** Busca sem diferenciar acentos nem maiúsculas. */
export function matchesSearch(name: string, query: string): boolean {
  const normalize = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  return normalize(name).includes(normalize(query.trim()));
}

/** O que o rascunho do questionário guarda: o que o repositório grava e o modelo escolhido. */
export function toEnvironmentDraft(state: EnvironmentFormState) {
  return { ...toEnvironmentInput(state), templateSlug: state.templateSlug };
}
