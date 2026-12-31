import type { Timers } from '../../src/data/sync/scheduler';

/**
 * O `setImmediate` de verdade, guardado ao carregar: o `renderRouter` do Expo Router liga os
 * temporizadores falsos do Jest, e o falso nunca dispararia dentro de `advance`.
 */
const realSetImmediate = setImmediate;

/** Relógio e temporizadores controlados pelo teste: o tempo só anda com `advance`. */
export function fakeTimers(
  start = 0,
): Timers & { advance(ms: number): Promise<void>; pending(): number } {
  let now = start;
  let seq = 0;
  const queue = new Map<number, { at: number; fn: () => void }>();
  return {
    now: () => now,
    setTimeout(fn, ms) {
      const id = ++seq;
      queue.set(id, { at: now + ms, fn });
      return id;
    },
    clearTimeout(handle) {
      queue.delete(handle as number);
    },
    pending: () => queue.size,
    async advance(ms) {
      const target = now + ms;
      for (;;) {
        const due = [...queue.entries()]
          .filter(([, t]) => t.at <= target)
          .sort((a, b) => a[1].at - b[1].at)[0];
        if (!due) break;
        queue.delete(due[0]);
        now = due[1].at;
        due[1].fn();
        await new Promise((r) => realSetImmediate(r));
      }
      now = target;
    },
  };
}
