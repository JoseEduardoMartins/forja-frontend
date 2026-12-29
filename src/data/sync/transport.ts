import type { SupabaseClient } from '@supabase/supabase-js';

/** Um item enviado a `sync_push`. */
export type PushMutation = {
  mutation_id: string;
  table_name: string;
  operation: 'upsert' | 'delete';
  payload: Record<string, unknown>;
};

export type PushResult = {
  mutation_id: string;
  status: 'applied' | 'duplicate' | 'superseded' | 'rejected' | 'retry';
  code?: string;
  message?: string;
};

export type PullCursor = { updated_at: string; key: unknown[] };

export type PullPage = {
  rows: Record<string, unknown>[];
  has_more: boolean;
  next: PullCursor | null;
};

/**
 * Por que a chamada falhou:
 * - `network`: sem conexão ou servidor fora do ar. Tenta de novo, com espera crescente.
 * - `unauthorized`: sessão recusada. Para até a pessoa entrar de novo; nada é descartado.
 * - `server`: o servidor recusou a chamada inteira. Também tenta de novo com espera: um erro de
 *   programa não pode apagar dados.
 */
export class SyncTransportError extends Error {
  constructor(
    readonly kind: 'network' | 'unauthorized' | 'server',
    message: string,
  ) {
    super(message);
    this.name = 'SyncTransportError';
  }
}

/** O que o sincronizador precisa do servidor: as duas RPCs, e nada mais. */
export type SyncTransport = {
  push(mutations: PushMutation[]): Promise<PushResult[]>;
  pull(table: string, after: PullCursor | null, pageSize: number): Promise<PullPage>;
};

type RpcError = { message: string; code?: string };

function classify(status: number, error: RpcError): SyncTransportError {
  if (status === 0) return new SyncTransportError('network', error.message);
  if (status === 401 || error.code === 'PGRST301' || error.code === 'PGRST303') {
    return new SyncTransportError('unauthorized', error.message);
  }
  if (status === 408 || status === 429 || status >= 500) {
    return new SyncTransportError('network', error.message);
  }
  return new SyncTransportError('server', `${error.code ?? status}: ${error.message}`);
}

/** Transporte pelas RPCs do Supabase, com a chave pública e a sessão do usuário. */
export function createSupabaseTransport(client: SupabaseClient): SyncTransport {
  return {
    async push(mutations) {
      const { data, error, status } = await client.rpc('sync_push', { mutations });
      if (error) throw classify(status, error);
      return data as PushResult[];
    },
    async pull(table, after, pageSize) {
      const { data, error, status } = await client.rpc('sync_pull', {
        table_name: table,
        after_updated_at: after?.updated_at ?? null,
        after_key: after?.key ?? null,
        page_size: pageSize,
      });
      if (error) throw classify(status, error);
      return data as PullPage;
    },
  };
}
