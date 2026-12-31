import type Ionicons from '@expo/vector-icons/Ionicons';
import type { ComponentProps } from 'react';

import type { EquipmentCategory } from '@/domain/types';

type IconName = ComponentProps<typeof Ionicons>['name'];

/** Nome e ícone de cada categoria (continuação, 3.2). */
export const CATEGORY_TEXT: Record<EquipmentCategory, { label: string; icon: IconName }> = {
  free_weights: { label: 'Peso livre', icon: 'barbell-outline' },
  benches_racks: { label: 'Bancos e suportes', icon: 'albums-outline' },
  machines: { label: 'Máquinas', icon: 'cog-outline' },
  cables: { label: 'Polias', icon: 'git-network-outline' },
  bars: { label: 'Barras e paralelas', icon: 'remove-outline' },
  bands_suspension: { label: 'Elásticos e fitas', icon: 'link-outline' },
  floor: { label: 'Chão e acessórios', icon: 'body-outline' },
  cardio: { label: 'Cardio', icon: 'bicycle-outline' },
  household: { label: 'Objetos da casa', icon: 'home-outline' },
};

export const SPACE_OPTIONS = [
  { value: 'normal', label: 'Normal', description: 'Dá para dar alguns passos e deitar no chão.' },
  { value: 'small', label: 'Pequeno', description: 'Pouco espaço para se mover.' },
] as const;

export const IMPACT_OPTIONS = [
  { value: 'yes', label: 'Sim' },
  { value: 'no', label: 'Não', description: 'O treino evita saltos e exercícios barulhentos.' },
] as const;
