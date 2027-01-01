import { useEffect, useReducer } from 'react';
import { create } from 'zustand';

import {
  addTime,
  countdown,
  elapsedMs,
  isFinished,
  isRunning,
  pause,
  remainingMs,
  repsCounted,
  rest,
  resume,
  stopwatch,
  type Countdown,
  type Stopwatch,
} from '@/domain/tracking/timer';
import { useLocalData } from '@/features/sync/LocalDataProvider';

import { getSessionDevice } from './device';

/** O cronômetro da série em andamento (decisão 113). */
export type WorkTimer =
  | { kind: 'countdown'; sessionExerciseId: string; setNumber: number; timer: Countdown }
  | {
      kind: 'reps';
      sessionExerciseId: string;
      setNumber: number;
      watch: Stopwatch;
      secondsPerRep: number;
    };

type RestState = { token: number; timer: Countdown; notificationId: string | null };

type State = {
  sessionId: string | null;
  rest: RestState | null;
  work: WorkTimer | null;
  /** O descanso acabou sozinho: a tela mostra o aviso até a próxima série. */
  restEnded: boolean;
};

const EMPTY: State = { sessionId: null, rest: null, work: null, restEnded: false };

/**
 * Os cronômetros da sessão ficam fora da tela para sobreviverem a ir a Hoje e voltar. Só na
 * memória: com o app fechado de vez, a sessão volta na próxima série, sem o descanso (decisão 115).
 * Guarda só tempos, nenhum dado pessoal.
 */
const useStore = create<State>(() => EMPTY);

/** Para os testes e para a troca de conta: esquece os cronômetros. */
export function resetSessionTimers(): void {
  useStore.setState(EMPTY, true);
}

const TICK_MS = 250;
let tokens = 0;

/**
 * Os cronômetros de uma sessão. A tela é redesenhada a cada 250 ms enquanto algum corre; o tempo
 * vem sempre do relógio (horário de término), certo mesmo depois do segundo plano (EXE-04).
 */
export function useSessionTimers(sessionId: string) {
  const { now, timers } = useLocalData();
  const device = getSessionDevice();
  const state = useStore((s) => (s.sessionId === sessionId ? s : EMPTY));
  const clock = () => Date.parse(now());
  const running =
    state.rest !== null ||
    (state.work !== null &&
      isRunning(state.work.kind === 'countdown' ? state.work.timer.watch : state.work.watch));
  const [, tick] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    if (!running) return;
    let handle = timers.setTimeout(function again() {
      tick();
      handle = timers.setTimeout(again, TICK_MS);
    }, TICK_MS);
    return () => timers.clearTimeout(handle);
  }, [running, timers]);
  const nowMs = clock();

  const patch = (next: Partial<State>) =>
    useStore.setState((s) => ({ ...(s.sessionId === sessionId ? s : EMPTY), ...next, sessionId }));
  const current = () => {
    const s = useStore.getState();
    return s.sessionId === sessionId ? s : EMPTY;
  };
  const cancelNotification = (r: RestState | null) => {
    if (r?.notificationId) void device.cancelRestEnd(r.notificationId);
  };
  /** Agenda o aviso; se o descanso mudou enquanto isso, cancela o aviso que ficou velho. */
  const schedule = async (token: number, seconds: number) => {
    if (!(await device.allowNotifications())) return;
    const id = await device.scheduleRestEnd(seconds);
    const r = current().rest;
    if (r?.token !== token) {
      void device.cancelRestEnd(id);
      return;
    }
    patch({ rest: { ...r, notificationId: id } });
  };

  // O descanso que chega a zero vibra e deixa o aviso na tela.
  const restOver = state.rest !== null && isFinished(state.rest.timer, nowMs);
  useEffect(() => {
    if (!restOver) return;
    device.vibrate();
    patch({ rest: null, restEnded: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- só na virada para zero
  }, [restOver]);

  return {
    nowMs,
    restEnded: state.restEnded,
    rest: state.rest
      ? {
          remainingS: Math.ceil(remainingMs(state.rest.timer, nowMs) / 1000),
          totalS: Math.round(state.rest.timer.durationMs / 1000),
        }
      : null,
    work: state.work,

    /** Começa o descanso depois de uma série (decisão 114). */
    startRest(seconds: number) {
      cancelNotification(current().rest);
      const token = ++tokens;
      patch({ rest: { token, timer: rest(seconds, clock()), notificationId: null }, work: null });
      void schedule(token, seconds);
    },
    addRest(seconds: number) {
      const r = current().rest;
      if (!r) return;
      cancelNotification(r);
      const token = ++tokens;
      const timer = addTime(r.timer, seconds, clock());
      patch({ rest: { token, timer, notificationId: null } });
      void schedule(token, remainingMs(timer, clock()) / 1000);
    },
    skipRest() {
      cancelNotification(current().rest);
      patch({ rest: null });
    },
    /** Série registrada: sai o aviso do descanso e o cronômetro dela. */
    clearWork() {
      patch({ work: null, restEnded: false });
    },

    startCountdown(sessionExerciseId: string, setNumber: number, seconds: number) {
      patch({
        work: {
          kind: 'countdown',
          sessionExerciseId,
          setNumber,
          timer: resume(countdown(seconds), clock()),
        },
        restEnded: false,
      });
    },
    startReps(sessionExerciseId: string, setNumber: number, secondsPerRep: number) {
      patch({
        work: {
          kind: 'reps',
          sessionExerciseId,
          setNumber,
          watch: resume(stopwatch(), clock()),
          secondsPerRep,
        },
        restEnded: false,
      });
    },
    toggleWork() {
      const w = current().work;
      if (!w) return;
      const t = clock();
      if (w.kind === 'countdown') {
        patch({
          work: { ...w, timer: isRunning(w.timer.watch) ? pause(w.timer, t) : resume(w.timer, t) },
        });
      } else {
        patch({
          work: { ...w, watch: isRunning(w.watch) ? pause(w.watch, t) : resume(w.watch, t) },
        });
      }
    },
    vibrate: () => device.vibrate(),
  };
}

export type SessionTimers = ReturnType<typeof useSessionTimers>;

/** O que o cronômetro da série mede agora. */
export function workReading(work: WorkTimer, nowMs: number) {
  if (work.kind === 'countdown') {
    const doneMs = elapsedMs(work.timer.watch, nowMs);
    return {
      kind: 'countdown' as const,
      running: isRunning(work.timer.watch),
      finished: isFinished(work.timer, nowMs),
      remainingMs: remainingMs(work.timer, nowMs),
      remainingS: Math.ceil(remainingMs(work.timer, nowMs) / 1000),
      doneS: Math.min(Math.floor(doneMs / 1000), Math.round(work.timer.durationMs / 1000)),
    };
  }
  return {
    kind: 'reps' as const,
    running: isRunning(work.watch),
    finished: false,
    reps: repsCounted(work.watch, work.secondsPerRep, nowMs),
    elapsedS: Math.floor(elapsedMs(work.watch, nowMs) / 1000),
  };
}
