import { useMemo } from 'react';

import { isStepAnswered } from '@/domain/onboarding/validate';
import { BODY_AREAS, PREFERENCE_LIMITS } from '@/domain/profile/preferences';
import { MultiChoice, SingleChoice } from '@/ui';

import type { MuscleGroupOption } from '@/data/repositories/catalog';

import {
  BODY_AREA_LABELS,
  DAY_CHOICES,
  DURATION_CHOICES,
  GOAL_OPTIONS,
  LEVEL_OPTIONS,
  NO_LIMITATION,
  STYLE_OPTIONS,
} from '../labels';
import { StepLayout } from '../StepLayout';
import type { StepProps } from './types';

export function GoalStep({ answers, update, next, back }: StepProps) {
  return (
    <StepLayout
      step="goal"
      onBack={back}
      onNext={() => next()}
      canContinue={isStepAnswered('goal', answers)}
    >
      <SingleChoice
        label="Objetivo"
        options={GOAL_OPTIONS}
        value={answers.goal}
        onChange={(goal) => update({ goal })}
        testID="goal"
      />
    </StepLayout>
  );
}

export function LevelStep({ answers, update, next, back }: StepProps) {
  return (
    <StepLayout
      step="level"
      onBack={back}
      onNext={() => next()}
      canContinue={isStepAnswered('level', answers)}
    >
      <SingleChoice
        label="Experiência"
        options={LEVEL_OPTIONS}
        value={answers.level}
        onChange={(level) => update({ level })}
        testID="level"
      />
    </StepLayout>
  );
}

export function DaysStep({ answers, update, next, back }: StepProps) {
  return (
    <StepLayout
      step="days"
      onBack={back}
      onNext={() => next()}
      canContinue={isStepAnswered('days', answers)}
    >
      <SingleChoice
        label="Dias por semana"
        options={DAY_CHOICES}
        value={answers.daysPerWeek !== undefined ? String(answers.daysPerWeek) : undefined}
        onChange={(v) => update({ daysPerWeek: Number(v) })}
        testID="days"
      />
    </StepLayout>
  );
}

export function DurationStep({ answers, update, next, back }: StepProps) {
  return (
    <StepLayout
      step="duration"
      onBack={back}
      onNext={() => next()}
      canContinue={isStepAnswered('duration', answers)}
    >
      <SingleChoice
        label="Duração do treino"
        options={DURATION_CHOICES}
        value={answers.sessionMinutes !== undefined ? String(answers.sessionMinutes) : undefined}
        onChange={(v) => update({ sessionMinutes: Number(v) })}
        testID="duration"
      />
    </StepLayout>
  );
}

export function StyleStep({ answers, update, next, back }: StepProps) {
  return (
    <StepLayout
      step="style"
      onBack={back}
      onNext={() => next()}
      canContinue={isStepAnswered('style', answers)}
    >
      <SingleChoice
        label="Estilo de treino"
        options={STYLE_OPTIONS}
        value={answers.trainingStyle}
        onChange={(trainingStyle) => update({ trainingStyle })}
        testID="style"
      />
    </StepLayout>
  );
}

/** Opcional: continuar sem escolher nenhum vale. */
export function PrioritiesStep({
  answers,
  update,
  next,
  back,
  muscles,
}: StepProps & { muscles: MuscleGroupOption[] }) {
  const options = useMemo(() => muscles.map((m) => ({ value: m.id, label: m.name })), [muscles]);
  return (
    <StepLayout
      step="priorities"
      onBack={back}
      onNext={() => next({ priorityMuscleIds: answers.priorityMuscleIds ?? [] })}
    >
      <MultiChoice
        label="Músculos prioritários"
        options={options}
        values={answers.priorityMuscleIds ?? []}
        onChange={(priorityMuscleIds) => update({ priorityMuscleIds })}
        max={PREFERENCE_LIMITS.priorityMuscles}
        testID="priority"
      />
    </StepLayout>
  );
}

type AreaOrNone = (typeof BODY_AREAS)[number] | typeof NO_LIMITATION;

const LIMITATION_OPTIONS = [
  { value: NO_LIMITATION, label: 'Nenhuma limitação' },
  ...BODY_AREAS.map((area) => ({ value: area, label: BODY_AREA_LABELS[area] })),
] as const;

/**
 * "Nenhuma limitação" e as áreas se excluem: marcar "nenhuma" limpa as áreas, e marcar uma área
 * desmarca "nenhuma". Sem resposta, não avança.
 */
export function LimitationsStep({ answers, update, next, back }: StepProps) {
  const values: AreaOrNone[] =
    answers.limitations === undefined
      ? []
      : answers.limitations.length === 0
        ? [NO_LIMITATION]
        : answers.limitations;
  const change = (chosen: AreaOrNone[]) => {
    const pickedNone = chosen.includes(NO_LIMITATION) && !values.includes(NO_LIMITATION);
    if (pickedNone) return update({ limitations: [] });
    const areas = chosen.filter((v): v is (typeof BODY_AREAS)[number] => v !== NO_LIMITATION);
    update({ limitations: areas.length === 0 && chosen.length === 0 ? undefined : areas });
  };
  return (
    <StepLayout
      step="limitations"
      onBack={back}
      onNext={() => next()}
      canContinue={isStepAnswered('limitations', answers)}
    >
      <MultiChoice
        label="Limitações"
        options={LIMITATION_OPTIONS}
        values={values}
        onChange={change}
        testID="limitation"
      />
    </StepLayout>
  );
}
