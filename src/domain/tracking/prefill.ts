import type { WorkoutControls } from '../controls/schema';
import type { SetValues } from './set-validation';

type Tracked = Pick<WorkoutControls, 'tracksReps' | 'tracksTime' | 'tracksLoad'>;

const sameControls = (a: Tracked, b: Tracked) =>
  a.tracksReps === b.tracksReps && a.tracksTime === b.tracksTime && a.tracksLoad === b.tracksLoad;

/**
 * Os campos da próxima série (decisão 112): a última série do exercício nesta sessão; na primeira,
 * a última da sessão anterior com os mesmos controles; sem nenhuma, a meta (mínimo da faixa e
 * carga-alvo). Campo vazio na origem usa a meta; controle desligado fica sempre vazio (EXE-01).
 */
export function prefillSet(
  controls: WorkoutControls,
  sources: {
    lastInSession?: SetValues | null;
    previous?: { controls: Tracked; values: SetValues } | null;
  },
): SetValues {
  const from =
    sources.lastInSession ??
    (sources.previous && sameControls(sources.previous.controls, controls)
      ? sources.previous.values
      : null);
  return {
    reps: controls.tracksReps ? (from?.reps ?? controls.repsMin) : null,
    durationS: controls.tracksTime ? (from?.durationS ?? controls.durationMinS) : null,
    loadKg: controls.tracksLoad ? (from?.loadKg ?? controls.targetLoadKg) : null,
  };
}
