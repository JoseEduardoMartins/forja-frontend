import catalog from '../../src/data/local/catalog.json';
import type { Exercise, Prescription } from '../../src/domain/types';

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
