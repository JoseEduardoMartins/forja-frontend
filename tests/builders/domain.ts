import catalog from '../../src/data/local/catalog.json';
import {
  environmentFromTemplate,
  type EnvironmentTemplate,
} from '../../src/domain/environment/templates';
import type {
  Catalog,
  Environment,
  EnvironmentEquipment,
  Equipment,
  Exercise,
  MuscleGroup,
  Prescription,
} from '../../src/domain/types';

/** Prescrição válida com padrões neutros; cada teste informa só o que importa para ele. */
export function buildPrescription(overrides: Partial<Prescription> = {}): Prescription {
  return {
    sets: 3,
    reps: { min: 8, max: 12 },
    seconds: null,
    loadKg: null,
    loadMode: null,
    restSeconds: 90,
    isUnilateral: false,
    ...overrides,
  };
}

let exerciseSeq = 0;

/** Exercício de peso do corpo, sem equipamento, de baixo impacto. */
export function buildExercise(overrides: Partial<Exercise> = {}): Exercise {
  exerciseSeq += 1;
  const n = exerciseSeq.toString(16).padStart(12, '0');
  return {
    id: `e0000000-0000-4000-8000-${n}`,
    slug: `exercicio-${exerciseSeq}`,
    name: `Exercício ${exerciseSeq}`,
    instructions: 'Execute o movimento com controle.',
    movementPattern: 'squat',
    difficulty: 1,
    impact: 'low',
    isCompound: true,
    isUnilateral: false,
    tracksReps: true,
    tracksTime: false,
    tracksLoad: false,
    loadMode: 'total',
    spaceRequired: 'small',
    prefersMat: false,
    contraindications: [],
    familyId: null,
    familyLevel: null,
    muscles: [],
    equipmentOptions: [],
    ...overrides,
  };
}

/** O catálogo embutido, no formato do domínio. */
export const catalogExercises = catalog.exercises as Exercise[];
export const muscleId = (slug: string) => {
  const found = catalog.muscleGroups.find((m) => m.slug === slug);
  if (!found) throw new Error(`grupo muscular desconhecido: ${slug}`);
  return found.id;
};

export const domainCatalog: Catalog = {
  exercises: catalogExercises,
  equipment: catalog.equipment as Equipment[],
  muscleGroups: catalog.muscleGroups as MuscleGroup[],
};

export const equipmentBySlug = (slug: string) => {
  const found = domainCatalog.equipment.find((e) => e.slug === slug);
  if (!found) throw new Error(`equipamento desconhecido: ${slug}`);
  return found;
};

export const exerciseBySlug = (slug: string) => {
  const found = catalogExercises.find((e) => e.slug === slug);
  if (!found) throw new Error(`exercício desconhecido: ${slug}`);
  return found;
};

/** Um item do ambiente pelo slug do equipamento, sem detalhes de carga. */
export function item(
  slug: string,
  overrides: Partial<EnvironmentEquipment> = {},
): EnvironmentEquipment {
  return {
    equipmentId: equipmentBySlug(slug).id,
    quantity: 1,
    availableLoadsKg: null,
    loadStepKg: null,
    maxLoadKg: null,
    safetyConfirmed: false,
    ...overrides,
  };
}

/** Ambiente de espaço normal, que permite impacto, com os itens dados. */
export function buildEnvironment(
  equipment: EnvironmentEquipment[] = [],
  overrides: Partial<Environment> = {},
): Environment {
  return { space: 'normal', allowsImpact: true, equipment, ...overrides };
}

export const environmentTemplates = catalog.environmentTemplates as EnvironmentTemplate[];

/** O ambiente que um modelo do catálogo preenche, sem nada a mais. */
export function templateEnvironment(slug: string): Environment {
  const template = environmentTemplates.find((t) => t.slug === slug);
  if (!template) throw new Error(`modelo desconhecido: ${slug}`);
  return environmentFromTemplate(template, domainCatalog);
}

export const TEMPLATE_SLUGS = catalog.environmentTemplates.map((t) => t.slug);
