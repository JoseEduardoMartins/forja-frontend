import { PATTERN_LABELS } from '@/domain/generator/labels';
import type { Impact, LoadMode, MovementPattern } from '@/domain/types';
import type { ChoiceOption } from '@/ui';

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

export const PATTERN_CHOICES: ChoiceOption<MovementPattern>[] = (
  Object.keys(PATTERN_LABELS) as MovementPattern[]
).map((value) => ({ value, label: capitalize(PATTERN_LABELS[value]) }));

/** Dificuldade do catálogo (decisão 39): iniciante usa 1, intermediário até 2, avançado até 3. */
export const DIFFICULTY_CHOICES: ChoiceOption<'1' | '2' | '3'>[] = [
  { value: '1', label: 'Fácil', description: 'Para quem está começando.' },
  { value: '2', label: 'Média', description: 'Para nível intermediário ou avançado.' },
  { value: '3', label: 'Difícil', description: 'Só para nível avançado.' },
];

export const DIFFICULTY_LABELS: Record<1 | 2 | 3, string> = {
  1: 'Fácil',
  2: 'Média',
  3: 'Difícil',
};

export const IMPACT_CHOICES: ChoiceOption<Impact>[] = [
  { value: 'low', label: 'Baixo', description: 'Sem saltos nem corrida.' },
  { value: 'medium', label: 'Médio' },
  { value: 'high', label: 'Alto', description: 'Com saltos ou corrida.' },
];

export const IMPACT_LABELS: Record<Impact, string> = {
  low: 'Baixo',
  medium: 'Médio',
  high: 'Alto',
};

export const LOAD_MODE_CHOICES: ChoiceOption<LoadMode>[] = [
  {
    value: 'total',
    label: 'Carga total',
    description: 'O peso inteiro, como na barra ou na máquina.',
  },
  { value: 'per_side', label: 'Por lado', description: 'O peso de cada halter ou de cada lado.' },
  {
    value: 'added',
    label: 'Carga adicional',
    description: 'O peso somado ao corpo, como uma mochila.',
  },
  { value: 'assisted', label: 'Assistência', description: 'A ajuda da máquina ou do elástico.' },
];

export const CONTROL_CHOICES: ChoiceOption<'reps' | 'time' | 'load'>[] = [
  { value: 'reps', label: 'Repetições' },
  { value: 'time', label: 'Tempo' },
  { value: 'load', label: 'Carga' },
];
