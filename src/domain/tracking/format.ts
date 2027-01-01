import type { LoadMode, Prescription, Range } from '../types';
import type { SetValues } from './set-validation';

const number = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 });

/** Número em pt-BR: "2,5". */
export const formatNumber = (n: number) => number.format(n);

/** "42,5 kg", "40 kg" (DAT-03). O banco guarda sempre kg. */
export function formatKg(kg: number): string {
  return `${number.format(kg)} kg`;
}

/** "45 s", "15 min", "16 min 30 s", "1 h 5 min" (DAT-03). O banco guarda sempre segundos. */
export function formatDuration(totalSeconds: number): string {
  const seconds = Math.round(totalSeconds);
  if (seconds < 60) return `${seconds} s`;
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const rest = seconds % 60;
  const parts = [
    hours > 0 ? `${hours} h` : '',
    minutes > 0 ? `${minutes} min` : '',
    rest > 0 ? `${rest} s` : '',
  ];
  return parts.filter(Boolean).join(' ');
}

const formatRange = (range: Range, unit: (n: number) => string = String) =>
  range.min === range.max ? unit(range.min) : `${unit(range.min)}–${unit(range.max)}`;

/** Faixa de tempo: "30–45 s" e "10–15 min" com a unidade uma vez só; mistas, por extenso. */
export function formatSecondsRange(range: Range): string {
  if (range.min === range.max) return formatDuration(range.min);
  if (range.max < 60) return `${range.min}–${range.max} s`;
  if (range.min % 60 === 0 && range.max % 60 === 0)
    return `${range.min / 60}–${range.max / 60} min`;
  return `${formatDuration(range.min)}–${formatDuration(range.max)}`;
}

function formatLoad(kg: number, mode: LoadMode | null): string {
  switch (mode) {
    case 'per_side':
      return `${formatKg(kg)} de cada lado`;
    case 'assisted':
      return `assistência de ${formatKg(kg)}`;
    case 'added':
      return `+${formatKg(kg)}`;
    default:
      return formatKg(kg);
  }
}

/**
 * Os controles ligados, no formato dos documentos: "3 × 8–12, 40 kg", "3 × 4 repetições de 20 s",
 * "1 × 15 min" (CTL-13). Controle desligado não aparece; carga ainda vazia também não (GER-22).
 */
export function formatPrescription(p: Prescription): string {
  let body: string;
  if (p.reps && p.seconds) {
    const word = p.reps.min === 1 && p.reps.max === 1 ? 'repetição' : 'repetições';
    body = `${formatRange(p.reps)} ${word} de ${formatSecondsRange(p.seconds)}`;
  } else if (p.seconds) {
    body = formatSecondsRange(p.seconds);
  } else if (p.reps) {
    body = formatRange(p.reps);
  } else {
    body = '';
  }
  const load = p.loadKg !== null ? `, ${formatLoad(p.loadKg, p.loadMode)}` : '';
  return `${p.sets} × ${body}${load}`;
}

/** Relógio do cronômetro: "0:45", "1:30", "1:02:03". Nada negativo. */
export function formatClock(totalSeconds: number): string {
  const seconds = Math.max(0, Math.ceil(totalSeconds));
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = String(seconds % 60).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
}

/**
 * Uma série feita, só com o que foi registrado: "10 repetições, 40 kg", "4 repetições de 20 s",
 * "45 s" (EXE-01). Sem nenhum valor, "Sem valores".
 */
export function formatSet(values: SetValues, loadMode: LoadMode | null): string {
  const { reps, durationS, loadKg } = values;
  const repsText = reps === null ? null : `${reps} ${reps === 1 ? 'repetição' : 'repetições'}`;
  const body =
    repsText && durationS !== null
      ? `${repsText} de ${formatDuration(durationS)}`
      : (repsText ?? (durationS !== null ? formatDuration(durationS) : null));
  const load = loadKg === null ? null : formatLoad(loadKg, loadMode);
  return [body, load].filter(Boolean).join(', ') || 'Sem valores';
}
