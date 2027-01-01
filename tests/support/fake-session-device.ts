import type { SessionDevice } from '../../src/features/session/device';

/** O aparelho falso da execução: guarda o que foi pedido, sem avisos de verdade. */
export function fakeSessionDevice(options: { permission?: 'granted' | 'denied' } = {}) {
  let answered = false;
  let seq = 0;
  const calls = {
    permissionRequests: 0,
    vibrations: 0,
    scheduled: new Map<string, number>(),
    cancelled: [] as string[],
  };
  const device: SessionDevice = {
    async allowNotifications() {
      if (!answered) {
        calls.permissionRequests++;
        answered = true;
      }
      return (options.permission ?? 'granted') === 'granted';
    },
    async scheduleRestEnd(seconds) {
      const id = `aviso-${++seq}`;
      calls.scheduled.set(id, seconds);
      return id;
    },
    async cancelRestEnd(id) {
      calls.cancelled.push(id);
      calls.scheduled.delete(id);
    },
    vibrate() {
      calls.vibrations++;
    },
  };
  return { device, calls };
}
