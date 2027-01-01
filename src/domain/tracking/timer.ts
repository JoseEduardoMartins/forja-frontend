/**
 * Cronômetros calculados pelo horário (seção 8, tela de execução): nada conta em memória, então o
 * tempo fica certo com o app em segundo plano (EXE-04). `now` é o horário em milissegundos, do
 * relógio do runtime; o domínio não lê o relógio.
 */

/** Cronômetro que pode pausar: o tempo acumulado e, correndo, desde quando. */
export type Stopwatch = { readonly accumulatedMs: number; readonly runningSince: number | null };

/** Contagem regressiva: um cronômetro e quanto ele deve durar. */
export type Countdown = { readonly durationMs: number; readonly watch: Stopwatch };

export const stopwatch = (): Stopwatch => ({ accumulatedMs: 0, runningSince: null });

export function elapsedMs(watch: Stopwatch, now: number): number {
  const running = watch.runningSince === null ? 0 : Math.max(0, now - watch.runningSince);
  return watch.accumulatedMs + running;
}

export function isRunning(watch: Stopwatch): boolean {
  return watch.runningSince !== null;
}

/** Começa ou retoma. Já correndo, nada muda. */
export function resume<T extends Stopwatch | Countdown>(timer: T, now: number): T {
  if ('watch' in timer) return { ...timer, watch: resume(timer.watch, now) };
  if (timer.runningSince !== null) return timer;
  return { ...timer, runningSince: now };
}

/** Pausa, guardando o tempo até agora. Já pausado, nada muda. */
export function pause<T extends Stopwatch | Countdown>(timer: T, now: number): T {
  if ('watch' in timer) return { ...timer, watch: pause(timer.watch, now) };
  if (timer.runningSince === null) return timer;
  return { accumulatedMs: elapsedMs(timer, now), runningSince: null } as T;
}

/** Contagem regressiva parada, com a duração em segundos. */
export const countdown = (seconds: number): Countdown => ({
  durationMs: Math.max(0, seconds) * 1000,
  watch: stopwatch(),
});

export function remainingMs(timer: Countdown, now: number): number {
  return Math.max(0, timer.durationMs - elapsedMs(timer.watch, now));
}

export function isFinished(timer: Countdown, now: number): boolean {
  return remainingMs(timer, now) === 0;
}

/** Repetições contadas no tempo por repetição: uma a cada `secondsPerRep` (decisão 113). */
export function repsCounted(watch: Stopwatch, secondsPerRep: number, now: number): number {
  if (secondsPerRep <= 0) return 0;
  return Math.floor(elapsedMs(watch, now) / (secondsPerRep * 1000));
}

/** O descanso começa correndo, ao concluir a série (EXE-12). */
export const rest = (seconds: number, now: number): Countdown => resume(countdown(seconds), now);

/** "+15 s": soma ao que falta agora; depois de zerado, volta a contar a partir de agora. */
export function addTime(timer: Countdown, seconds: number, now: number): Countdown {
  const elapsed = elapsedMs(timer.watch, now);
  const remaining = remainingMs(timer, now);
  return { ...timer, durationMs: elapsed + remaining + seconds * 1000 };
}

/** "Pular": encerra na hora. */
export function skip(timer: Countdown, now: number): Countdown {
  return { ...timer, durationMs: elapsedMs(timer.watch, now) };
}
