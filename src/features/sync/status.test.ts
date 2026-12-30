import type { SyncState } from '@/data/sync/engine';

import { formatSyncedAt, pendingText, SYNC_STATUS_LABEL, syncStatusOf } from './status';

const base: SyncState = {
  running: false,
  lastSyncedAt: '2027-03-10T12:00:00.000Z',
  pending: 0,
  blocked: 0,
  problem: null,
  failures: 0,
  retryAt: null,
};

describe('estado da sincronização', () => {
  it.each<[string, Partial<SyncState>, string]>([
    ['tudo enviado', {}, 'Sincronizado'],
    ['nunca sincronizou', { lastSyncedAt: null }, 'Salvo neste aparelho'],
    ['alteração esperando envio', { pending: 2 }, 'Salvo neste aparelho'],
    ['sem rede', { problem: 'network', failures: 1 }, 'Salvo neste aparelho'],
    ['servidor fora', { problem: 'server' }, 'Salvo neste aparelho'],
    ['em andamento', { running: true, pending: 3 }, 'Sincronizando'],
    ['item recusado', { blocked: 1 }, 'Precisa de atenção'],
    ['item recusado durante o envio', { blocked: 1, running: true }, 'Precisa de atenção'],
    ['sessão terminada', { problem: 'unauthorized', pending: 1 }, 'Precisa de atenção'],
  ])('SIN-21: %s → %s', (_case, patch, label) => {
    expect(SYNC_STATUS_LABEL[syncStatusOf({ ...base, ...patch })]).toBe(label);
  });

  it('SIN-22: última sincronização no fuso de São Paulo, inclusive na virada do dia', () => {
    expect(formatSyncedAt('2027-03-10T12:05:00.000Z')).toBe(
      'Última sincronização: 10/03/2027, 09:05',
    );
    expect(formatSyncedAt('2027-03-11T01:30:00.000Z')).toBe(
      'Última sincronização: 10/03/2027, 22:30',
    );
    expect(formatSyncedAt(null)).toBe('Ainda não sincronizado');
  });

  it('SIN-22: quantidade pendente no singular e no plural', () => {
    expect(pendingText(0)).toBe('Nenhuma alteração esperando envio');
    expect(pendingText(1)).toBe('1 alteração esperando envio');
    expect(pendingText(7)).toBe('7 alterações esperando envio');
  });
});
