import type { Prescription } from '../types';
import { formatDuration, formatPrescription } from './format';
import type { SessionOrigin } from './snapshot';

/** Um exercício da sessão, como a conclusão precisa dele (decisão 118). */
export type SessionItem = {
  /** O id do exercício na sessão. */
  id: string;
  exerciseId: string;
  /** O exercício do plano que ele representa; `null` quando foi adicionado na sessão. */
  workoutExerciseId: string | null;
  origin: SessionOrigin;
  skipped: boolean;
  prescription: Prescription;
};

/** Um exercício do treino no plano, como está agora. */
export type PlanItem = { id: string; exerciseId: string; prescription: Prescription };

export type PrescriptionField = 'sets' | 'reps' | 'time' | 'load' | 'rest';

export type PlanChange =
  | {
      kind: 'prescription';
      sessionExerciseId: string;
      workoutExerciseId: string;
      exerciseId: string;
      prescription: Prescription;
      fields: PrescriptionField[];
    }
  | {
      kind: 'swap';
      sessionExerciseId: string;
      workoutExerciseId: string;
      fromExerciseId: string;
      exerciseId: string;
      prescription: Prescription;
    }
  | { kind: 'add'; sessionExerciseId: string; exerciseId: string; prescription: Prescription };

/** Troca ou exercício adicionado que não dá para fazer no ambiente do treino. */
export type BlockedChange = { sessionExerciseId: string; exerciseId: string; kind: 'swap' | 'add' };

export type PlanChanges = { changes: PlanChange[]; blocked: BlockedChange[] };

const sameRange = (a: { min: number; max: number } | null, b: typeof a) =>
  a === null || b === null ? a === b : a.min === b.min && a.max === b.max;

/** Os mesmos controles ligados, no mesmo modo de carga. */
const sameTracking = (a: Prescription, b: Prescription) =>
  (a.reps === null) === (b.reps === null) &&
  (a.seconds === null) === (b.seconds === null) &&
  a.loadMode === b.loadMode;

function changedFields(session: Prescription, plan: Prescription): PrescriptionField[] {
  const fields: PrescriptionField[] = [];
  if (session.sets !== plan.sets) fields.push('sets');
  if (!sameRange(session.reps, plan.reps)) fields.push('reps');
  if (!sameRange(session.seconds, plan.seconds)) fields.push('time');
  if (session.loadKg !== plan.loadKg) fields.push('load');
  if (session.restSeconds !== plan.restSeconds) fields.push('rest');
  return fields;
}

/**
 * O que a sessão pode levar ao treino do plano ao concluir (decisão 118): séries, faixas, carga e
 * descanso mudados na sessão, trocas e exercícios adicionados. Nunca vão o exercício pulado e o
 * que veio de "Treinar em outro lugar hoje" (EXE-06). Troca e exercício adicionado só vão se forem
 * possíveis no ambiente do treino; os outros voltam em `blocked`, para a tela explicar.
 *
 * `plan` é o treino como está agora, `null` quando ele saiu do plano ativo: aí nada vai. Um
 * exercício que saiu do treino, ou cujos controles mudaram no plano durante a sessão, fica como
 * está no plano.
 */
export function planChanges(
  session: readonly SessionItem[],
  plan: readonly PlanItem[] | null,
  isAvailable: (exerciseId: string) => boolean,
): PlanChanges {
  const result: PlanChanges = { changes: [], blocked: [] };
  if (plan === null) return result;
  const rows = new Map(plan.map((p) => [p.id, p]));

  const add = (item: SessionItem) => {
    if (isAvailable(item.exerciseId)) {
      result.changes.push({
        kind: 'add',
        sessionExerciseId: item.id,
        exerciseId: item.exerciseId,
        prescription: item.prescription,
      });
    } else {
      result.blocked.push({ sessionExerciseId: item.id, exerciseId: item.exerciseId, kind: 'add' });
    }
  };

  for (const item of session) {
    if (item.skipped || item.origin === 'adapted') continue;
    if (item.origin === 'added' || item.workoutExerciseId === null) {
      add(item);
      continue;
    }
    const row = rows.get(item.workoutExerciseId);
    if (!row) continue;
    if (row.exerciseId !== item.exerciseId) {
      // Só uma troca da sessão muda o exercício; o plano pode ter trocado o dele no meio tempo.
      if (item.origin !== 'swapped') continue;
      if (isAvailable(item.exerciseId)) {
        result.changes.push({
          kind: 'swap',
          sessionExerciseId: item.id,
          workoutExerciseId: row.id,
          fromExerciseId: row.exerciseId,
          exerciseId: item.exerciseId,
          prescription: item.prescription,
        });
      } else {
        result.blocked.push({
          sessionExerciseId: item.id,
          exerciseId: item.exerciseId,
          kind: 'swap',
        });
      }
      continue;
    }
    if (!sameTracking(item.prescription, row.prescription)) continue;
    const fields = changedFields(item.prescription, row.prescription);
    if (fields.length === 0) continue;
    result.changes.push({
      kind: 'prescription',
      sessionExerciseId: item.id,
      workoutExerciseId: row.id,
      exerciseId: item.exerciseId,
      prescription: item.prescription,
      fields,
    });
  }
  return result;
}

const FIELD_NAMES: Record<PrescriptionField, string> = {
  sets: 'séries',
  reps: 'repetições',
  time: 'tempo',
  load: 'carga',
  rest: 'descanso',
};

const joinNames = (names: string[]) =>
  names.length <= 1 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} e ${names.at(-1)}`;

const withRest = (p: Prescription) =>
  `${formatPrescription(p)}, descanso de ${formatDuration(p.restSeconds)}`;

/** A mudança em uma frase, para a confirmação de "Atualizar o treino" (decisão 118). */
export function describePlanChange(change: PlanChange, nameOf: (id: string) => string): string {
  switch (change.kind) {
    case 'prescription':
      return `${nameOf(change.exerciseId)}: ${joinNames(
        change.fields.map((f) => FIELD_NAMES[f]),
      )} (${withRest(change.prescription)})`;
    case 'swap':
      return `Trocar ${nameOf(change.fromExerciseId)} por ${nameOf(change.exerciseId)} (${withRest(
        change.prescription,
      )})`;
    case 'add':
      return `Adicionar ${nameOf(change.exerciseId)} (${withRest(change.prescription)})`;
  }
}

/** Por que a troca ou o exercício adicionado fica fora do treino. */
export function describeBlocked(
  blocked: BlockedChange,
  nameOf: (id: string) => string,
  environmentName: string | null,
): string {
  const where = environmentName ? `em ${environmentName}` : 'no ambiente deste treino';
  return `${nameOf(blocked.exerciseId)} fica só nesta sessão: não dá para fazer ${where}.`;
}
