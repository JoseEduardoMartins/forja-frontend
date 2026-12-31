import { loadSource } from '../environment/loads';
import { isEnvironmentBound } from '../generator/prescription';
import type { Prescription, Range } from '../types';
import { PROGRESSION_VERSION, progressionConfig as config } from './config';
import { evaluateSession, sameControlsAndLoad, tracks, workSets } from './evaluate';
import { isBigJump, lighterLoad, nextLoad } from './loads';
import { achieved, ADVICE, describeReps, describeTime, REASONS } from './messages';
import { familyVariation } from './variations';
import type { ProgressionOptions, ProgressionSuggestion, ReasonCode, RecentSession } from './types';

type Draft = Omit<ProgressionSuggestion, 'algorithmVersion' | 'message'> & { advice: string };

const draft = (reasonCode: ReasonCode, advice: string, rest: Partial<Draft> = {}): Draft => ({
  action: 'maintain',
  variable: null,
  currentValue: null,
  suggestedValue: null,
  suggestedExerciseId: null,
  reasonCode,
  goal: null,
  advice,
  ...rest,
});

/** A faixa que termina em `max`, com a mesma largura, nunca abaixo de 1. */
export const rangeEndingAt = (range: Range, max: number): Range => ({
  min: Math.max(max - (range.max - range.min), 1),
  max,
});

/**
 * Indicação de progressão (seção 7 do original e 5 da continuação). Compara só as sessões seguidas
 * com os mesmos controles e a mesma carga do treino; máquinas e polias, só no mesmo ambiente
 * (PRO-27). Aplica a primeira regra que servir: dor, dados insuficientes, reduzir, aumentar, manter.
 * Nada muda o treino: a sugestão espera Aceitar, Ajustar valor ou Ignorar.
 */
export function suggestProgression(
  prescription: Prescription,
  recentSessions: readonly RecentSession[],
  options: ProgressionOptions,
): ProgressionSuggestion | null {
  if (options.workoutExerciseId === null) return null; // PRO-43
  const { exercise } = options;
  const t = tracks(prescription);
  const source = t.load ? loadSource(exercise, options.environment, options.catalog) : null;
  const bound = isEnvironmentBound(source, options.catalog);

  const sessions = recentSessions
    .filter((s) => s.status === 'completed')
    .sort((a, b) => b.finishedAt.localeCompare(a.finishedAt));
  const latest = sessions[0];
  const finish = (reason: string, d: Draft): ProgressionSuggestion => {
    const { advice, ...rest } = d;
    return { ...rest, message: `${reason} ${advice}`, algorithmVersion: PROGRESSION_VERSION };
  };

  // 1. Dor: nunca aumentar (PRO-09, PRO-38).
  if (latest?.hadPain) {
    return finish(REASONS.pain, draft('pain', ADVICE.pain, { action: 'swap' }));
  }

  const streak: RecentSession[] = [];
  for (const s of sessions) {
    const comparable =
      sameControlsAndLoad(s.prescription, prescription) &&
      (!bound || s.environmentId === options.environmentId);
    if (!comparable) break;
    streak.push(s);
  }
  const current = streak[0];
  if (!current) {
    const code = latest ? 'no_comparable_session' : 'insufficient_data';
    return finish(REASONS[code], draft(code, ADVICE[code]));
  }

  // 2. Dados insuficientes (PRO-10, PRO-11).
  const now = evaluateSession(current);
  if (now.insufficient) {
    return finish(REASONS.insufficient_data, draft('insufficient_data', ADVICE.insufficient_data));
  }
  const run = streak.slice(0, config.consecutiveSessions);
  const twice = run.length === config.consecutiveSessions;
  const evaluations = run.map(evaluateSession);

  const measure: 'reps' | 'time' = t.reps ? 'reps' : 'time';
  const range = (prescription.reps ?? prescription.seconds)!;
  const describe = (n: number) => (measure === 'reps' ? describeReps(n) : describeTime(n));
  const assisted = prescription.loadMode === 'assisted';
  const reference =
    prescription.loadKg ??
    (() => {
      const loads = workSets(current)
        .map((s) => s.loadKg)
        .filter((kg): kg is number => kg !== null);
      return loads.length > 0 ? Math.min(...loads) : null; // PRO-35
    })();

  // 3. Reduzir.
  const hardBelow = now.mostlyBelowMin && current.effort === 'hard';
  const belowTwice = twice && evaluations.every((e) => e.mostlyBelowMin);
  if (hardBelow || belowTwice) {
    const code: ReasonCode = hardBelow ? 'below_min_hard' : 'below_min_twice';
    const reason = REASONS[code](describe(range.min));
    return finish(reason, decrease(prescription, options, source, reference, assisted, code));
  }

  // 4. Aumentar.
  const atMax = now.allAtMax() && current.effort !== 'hard';
  const easyTwice =
    twice && run.every((s) => s.effort === 'easy') && evaluations.every((e) => e.allAtLeastMin);
  if (atMax || easyTwice) {
    const reason = atMax
      ? REASONS.all_at_max(achieved(prescription, now.completed))
      : REASONS.easy_twice;
    const code: ReasonCode = atMax ? 'all_at_max' : 'easy_twice';
    if (source && reference !== null) {
      const next = nextLoad(reference, source, assisted);
      if (next !== null) {
        const extra = t.reps
          ? { reps: config.load.bigJumpExtraReps, seconds: 0 }
          : { reps: 0, seconds: config.load.bigJumpExtraSeconds };
        if (isBigJump(reference, next) && !now.allAtMax(extra)) {
          const goal = range.max + (t.reps ? extra.reps : extra.seconds);
          return finish(
            reason,
            draft('needs_extra_for_big_jump', ADVICE.bigJump(next, describe(goal)), {
              goal: { variable: measure, value: goal },
            }),
          );
        }
        // Carga sobe; repetições ou tempo voltam ao mínimo, ou ficam se os três estão ligados.
        const goal = t.reps && t.time ? null : { variable: measure, value: range.min };
        return finish(
          reason,
          draft(
            code,
            assisted ? ADVICE.lessHelp(next) : ADVICE.load(next, goal && describe(goal.value)),
            {
              action: 'increase',
              variable: 'load',
              currentValue: reference,
              suggestedValue: next,
              goal,
            },
          ),
        );
      }
    }
    // Sem carga para subir (carga máxima, PRO-24, ou sem informação de carga, decisão 46).
    return finish(reason, increaseWithoutLoad(prescription, options, code));
  }

  // 5. Manter, buscando o máximo da faixa.
  return finish(
    REASONS.within_range,
    draft('within_range', ADVICE.keepGoing(describe(range.max)), {
      variable: measure,
      goal: { variable: measure, value: range.max },
    }),
  );
}

/** Repetições ou tempo sobem pela tabela da seção 7; no limite, variação mais difícil. */
function increaseWithoutLoad(
  p: Prescription,
  options: ProgressionOptions,
  code: ReasonCode,
): Draft {
  const { exercise } = options;
  const harder = () => {
    const variation = familyVariation(exercise, 'harder', options);
    return variation
      ? draft(code, ADVICE.harder(variation), {
          action: 'harder_variation',
          suggestedExerciseId: variation.id,
        })
      : draft('slower_tempo', ADVICE.slowerTempo); // PRO-28
  };
  const raise = (variable: 'reps' | 'time', range: Range, max: number, perRep = false) =>
    draft(
      code,
      variable === 'reps'
        ? ADVICE.repsRange(rangeEndingAt(range, max))
        : ADVICE.timeRange(rangeEndingAt(range, max), perRep),
      { action: 'increase', variable, currentValue: range.max, suggestedValue: max },
    );

  if (p.reps && p.seconds) {
    // Repetições + tempo: +5 s por repetição até 30 s; depois +1 repetição até 5 (decisão 43).
    const rt = config.repsAndTime;
    if (p.seconds.max < rt.secondsCeiling) {
      return raise(
        'time',
        p.seconds,
        Math.min(p.seconds.max + rt.secondsStep, rt.secondsCeiling),
        true,
      );
    }
    if (p.reps.max < rt.repsCeiling) {
      return raise('reps', p.reps, Math.min(p.reps.max + rt.repsStep, rt.repsCeiling));
    }
    return harder();
  }
  if (p.reps) {
    const max = p.reps.max + config.reps.step;
    return max > config.reps.ceiling ? harder() : raise('reps', p.reps, max);
  }
  const seconds = p.seconds!;
  if (exercise.movementPattern === 'cardio') {
    // Cardio: +10%, até a duração da sessão (PRO-18, decisão 17).
    const limit = options.sessionMinutes * config.cardio.secondsPerMinute;
    const max = Math.min(Math.round(seconds.max * (1 + config.cardio.increaseRatio)), limit);
    return max > seconds.max
      ? raise('time', seconds, max)
      : draft('session_limit', ADVICE.sessionLimit);
  }
  const max = seconds.max + config.time.step;
  return max > config.time.isometricCeilingSeconds ? harder() : raise('time', seconds, max);
}

/**
 * Reduzir: carga mais leve, de 5% a 10%; sem passo cabível, a meta de repetições ou tempo
 * (decisão 19). Sem carga para reduzir, o nível anterior da família (PRO-36).
 */
function decrease(
  p: Prescription,
  options: ProgressionOptions,
  source: ReturnType<typeof loadSource>,
  reference: number | null,
  assisted: boolean,
  code: ReasonCode,
): Draft {
  if (source && reference !== null) {
    const lighter = lighterLoad(reference, source, assisted);
    if (lighter !== null) {
      return draft(code, assisted ? ADVICE.moreHelp(lighter) : ADVICE.load(lighter, null), {
        action: 'decrease',
        variable: 'load',
        currentValue: reference,
        suggestedValue: lighter,
      });
    }
    return lowerGoal(p, options, code);
  }
  const easier = familyVariation(options.exercise, 'easier', options);
  if (easier) {
    return draft(code, ADVICE.easier(easier), {
      action: 'easier_variation',
      suggestedExerciseId: easier.id,
    });
  }
  return lowerGoal(p, options, code);
}

/** A faixa desce pelo mesmo passo com que sobe. */
function lowerGoal(p: Prescription, options: ProgressionOptions, code: ReasonCode): Draft {
  const perRep = p.reps !== null && p.seconds !== null;
  const variable: 'reps' | 'time' = p.reps && !perRep ? 'reps' : 'time';
  const range = (variable === 'reps' ? p.reps : p.seconds)!;
  let max: number;
  if (variable === 'reps') max = range.max - config.reps.step;
  else if (!perRep && options.exercise.movementPattern === 'cardio')
    max = Math.round(range.max * (1 - config.cardio.increaseRatio));
  else max = range.max - (perRep ? config.repsAndTime.secondsStep : config.time.step);
  max = Math.max(max, 1);
  if (max >= range.max) return draft('cannot_reduce', ADVICE.cannotReduce);
  const next = rangeEndingAt(range, max);
  return draft(
    code,
    variable === 'reps' ? ADVICE.repsRange(next) : ADVICE.timeRange(next, perRep),
    { action: 'decrease', variable, currentValue: range.max, suggestedValue: max },
  );
}
