/**
 * Tipos do domínio: objetos simples, sem banco nem tela. Os nomes seguem o catálogo (camelCase) e
 * as colunas de `workout_exercises`, para a conversão ficar direta.
 */

export type MovementPattern =
  | 'squat'
  | 'hinge'
  | 'lunge'
  | 'horizontal_push'
  | 'vertical_push'
  | 'horizontal_pull'
  | 'vertical_pull'
  | 'isolation'
  | 'core'
  | 'cardio'
  | 'mobility';

export type Impact = 'low' | 'medium' | 'high';
export type LoadMode = 'added' | 'total' | 'per_side' | 'assisted';
export type ExperienceLevel = 'beginner' | 'intermediate' | 'advanced';
export type Goal = 'strength' | 'hypertrophy' | 'endurance' | 'weight_loss' | 'general_health';
export type TrainingStyle = 'balanced' | 'weights' | 'calisthenics';

export type MuscleSlug =
  | 'chest'
  | 'back'
  | 'shoulders'
  | 'biceps'
  | 'triceps'
  | 'abs'
  | 'lower_back'
  | 'glutes'
  | 'quads'
  | 'hamstrings'
  | 'calves';

export type EquipmentRequirement = {
  optionGroup: number;
  equipmentId: string;
  minQuantity: number;
};

export type Exercise = {
  id: string;
  slug: string;
  name: string;
  instructions: string;
  movementPattern: MovementPattern;
  difficulty: 1 | 2 | 3;
  impact: Impact;
  isCompound: boolean;
  isUnilateral: boolean;
  tracksReps: boolean;
  tracksTime: boolean;
  tracksLoad: boolean;
  loadMode: LoadMode;
  spaceRequired: 'small' | 'normal';
  prefersMat: boolean;
  contraindications: string[];
  familyId: string | null;
  familyLevel: number | null;
  muscles: { muscleGroupId: string; role: 'primary' | 'secondary' }[];
  /** Cada grupo é uma combinação: todos os itens do grupo são necessários; grupos são alternativas. */
  equipmentOptions: EquipmentRequirement[][];
};

export type Range = { min: number; max: number };

/**
 * Prescrição de um exercício no treino. Controle desligado é `null` (CTL-02); o tempo é por
 * repetição quando repetições e tempo estão ligados, e por série quando só o tempo está (CTL-03/04).
 */
export type Prescription = {
  sets: number;
  reps: Range | null;
  seconds: Range | null;
  loadKg: number | null;
  loadMode: LoadMode | null;
  restSeconds: number;
  isUnilateral: boolean;
};

export type EquipmentCategory =
  | 'floor'
  | 'free_weights'
  | 'benches_racks'
  | 'bars'
  | 'bands_suspension'
  | 'machines'
  | 'cables'
  | 'cardio'
  | 'household';

export type Equipment = {
  id: string;
  slug: string;
  name: string;
  category: EquipmentCategory;
  /** Objeto da casa: só conta marcado e confirmado como seguro (continuação, 3.2). */
  isImprovised: boolean;
  /** Passo padrão de carga; `null` em equipamento sem carga. */
  defaultLoadStepKg: number | null;
};

export type MuscleGroup = { id: string; slug: MuscleSlug; name: string };

/** Um equipamento marcado no ambiente, com os detalhes opcionais de carga. */
export type EnvironmentEquipment = {
  equipmentId: string;
  quantity: number;
  availableLoadsKg: number[] | null;
  loadStepKg: number | null;
  maxLoadKg: number | null;
  /** Objeto improvisado confirmado como firme, estável e capaz de suportar o peso. */
  safetyConfirmed: boolean;
};

export type Environment = {
  space: 'small' | 'normal';
  allowsImpact: boolean;
  equipment: EnvironmentEquipment[];
};

export type Catalog = {
  exercises: Exercise[];
  equipment: Equipment[];
  muscleGroups: MuscleGroup[];
};
