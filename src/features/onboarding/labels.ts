import type { ChoiceOption } from '@/ui';
import type { OnboardingStep } from '@/domain/onboarding/steps';
import { DAY_OPTIONS, SESSION_MINUTE_OPTIONS } from '@/domain/onboarding/validate';
import type { BODY_AREAS, GOALS, LEVELS, TRAINING_STYLES } from '@/domain/profile/preferences';

/** Título (cabeçalho) e explicação de cada passo. */
export const STEP_TEXT: Record<OnboardingStep, { title: string; subtitle?: string }> = {
  profile: { title: 'Vamos começar', subtitle: 'Conte um pouco sobre você.' },
  goal: { title: 'Qual é o seu objetivo?' },
  level: { title: 'Qual é a sua experiência com treino?' },
  days: { title: 'Quantos dias por semana você quer treinar?' },
  duration: { title: 'Quanto tempo você tem por treino?' },
  style: { title: 'Como você prefere treinar?' },
  priorities: {
    title: 'Quer dar prioridade a algum músculo?',
    subtitle: 'Opcional. Os músculos escolhidos recebem um pouco mais de atenção no treino.',
  },
  limitations: {
    title: 'Você tem alguma limitação ou dor?',
    subtitle: 'O treino evita exercícios que forçam essas áreas.',
  },
  environment: { title: 'Onde você vai treinar?' },
  consent: { title: 'Seus dados de saúde' },
  screening: { title: 'Triagem de saúde' },
};

export const GOAL_OPTIONS: ChoiceOption<(typeof GOALS)[number]>[] = [
  { value: 'strength', label: 'Força', description: 'Ficar mais forte, com menos repetições.' },
  { value: 'hypertrophy', label: 'Hipertrofia', description: 'Ganhar massa muscular.' },
  { value: 'endurance', label: 'Resistência', description: 'Aguentar mais repetições e tempo.' },
  {
    value: 'weight_loss',
    label: 'Emagrecimento',
    description: 'Treino com cardio para gastar mais.',
  },
  { value: 'general_health', label: 'Saúde geral', description: 'Ficar ativo e com disposição.' },
];

export const LEVEL_OPTIONS: ChoiceOption<(typeof LEVELS)[number]>[] = [
  { value: 'beginner', label: 'Iniciante', description: 'Nunca treinei ou parei há muito tempo.' },
  {
    value: 'intermediate',
    label: 'Intermediário',
    description: 'Treino com regularidade há alguns meses.',
  },
  { value: 'advanced', label: 'Avançado', description: 'Treino há anos e conheço os exercícios.' },
];

export const STYLE_OPTIONS: ChoiceOption<(typeof TRAINING_STYLES)[number]>[] = [
  {
    value: 'balanced',
    label: 'Equilibrado',
    description: 'Mistura exercícios com carga e com o peso do corpo.',
  },
  { value: 'weights', label: 'Com pesos', description: 'Prefere halteres, barras e máquinas.' },
  { value: 'calisthenics', label: 'Peso do corpo', description: 'Prefere exercícios sem carga.' },
];

export const DAY_CHOICES: ChoiceOption<string>[] = DAY_OPTIONS.map((n) => ({
  value: String(n),
  label: n === 1 ? '1 dia' : `${n} dias`,
}));

export const DURATION_CHOICES: ChoiceOption<string>[] = SESSION_MINUTE_OPTIONS.map((n) => ({
  value: String(n),
  label: `${n} minutos`,
}));

export const BODY_AREA_LABELS: Record<(typeof BODY_AREAS)[number], string> = {
  shoulder: 'Ombro',
  elbow: 'Cotovelo',
  wrist: 'Punho',
  neck: 'Pescoço',
  lower_back: 'Lombar',
  hip: 'Quadril',
  knee: 'Joelho',
  ankle: 'Tornozelo',
};

/** Opção de "nenhuma limitação": exclusiva com as áreas. */
export const NO_LIMITATION = 'none';

export const SEX_OPTIONS: ChoiceOption<'female' | 'male' | 'other' | 'unset'>[] = [
  { value: 'female', label: 'Feminino' },
  { value: 'male', label: 'Masculino' },
  { value: 'other', label: 'Outro' },
  { value: 'unset', label: 'Prefiro não informar' },
];
