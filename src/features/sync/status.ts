import type { SyncState } from '@/data/sync/engine';

export type SyncStatus = 'synced' | 'local' | 'syncing' | 'attention';

export const SYNC_STATUS_LABEL: Record<SyncStatus, string> = {
  synced: 'Sincronizado',
  local: 'Salvo neste aparelho',
  syncing: 'Sincronizando',
  attention: 'Precisa de atenção',
};

/**
 * O estado mostrado ao usuário (continuação, seção 2.5). "Precisa de atenção" só quando a pessoa
 * tem algo a fazer: itens recusados pelo servidor ou entrar de novo. Sem rede, tudo continua
 * "Salvo neste aparelho".
 */
export function syncStatusOf(state: SyncState): SyncStatus {
  if (state.blocked > 0 || state.problem === 'unauthorized') return 'attention';
  if (state.running) return 'syncing';
  if (state.pending > 0 || state.problem !== null || state.lastSyncedAt === null) return 'local';
  return 'synced';
}

const formatter = new Intl.DateTimeFormat('pt-BR', {
  timeZone: 'America/Sao_Paulo',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});

/** Data e hora da última sincronização no fuso de São Paulo. */
export function formatSyncedAt(iso: string | null): string {
  if (iso === null) return 'Ainda não sincronizado';
  return `Última sincronização: ${formatter.format(new Date(iso))}`;
}

export function pendingText(pending: number): string {
  if (pending === 0) return 'Nenhuma alteração esperando envio';
  return pending === 1 ? '1 alteração esperando envio' : `${pending} alterações esperando envio`;
}

export function blockedText(blocked: number): string {
  return blocked === 1
    ? '1 alteração foi recusada pelo servidor'
    : `${blocked} alterações foram recusadas pelo servidor`;
}

export function problemText(problem: SyncState['problem']): string | null {
  switch (problem) {
    case 'network':
      return 'Sem conexão no momento. As alterações continuam salvas neste aparelho e vão sozinhas quando a internet voltar.';
    case 'server':
      return 'O servidor não respondeu. Vamos tentar de novo em instantes.';
    case 'unauthorized':
      return 'Sua sessão terminou. Entre de novo para voltar a sincronizar.';
    default:
      return null;
  }
}
