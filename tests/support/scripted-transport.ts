import type {
  PullCursor,
  PullPage,
  PushMutation,
  PushResult,
  SyncTransport,
} from '../../src/data/sync/transport';

type PushHandler = (mutations: PushMutation[]) => PushResult[] | Promise<PushResult[]>;
type PullHandler = (
  table: string,
  after: PullCursor | null,
  pageSize: number,
) => PullPage | Promise<PullPage>;

export const emptyPage: PullPage = { rows: [], has_more: false, next: null };
export const applyAll: PushHandler = (mutations) =>
  mutations.map((m) => ({ mutation_id: m.mutation_id, status: 'applied' }));

/**
 * Servidor simulado só na fronteira: cada teste diz o que o envio e o recebimento respondem e
 * confere as chamadas. A lógica do servidor de verdade é testada em tests/sync.
 */
export function scriptedTransport(handlers: { push?: PushHandler; pull?: PullHandler } = {}) {
  const pushes: PushMutation[][] = [];
  const pulls: { table: string; after: PullCursor | null; pageSize: number }[] = [];
  const transport: SyncTransport = {
    async push(mutations) {
      pushes.push(mutations);
      return (handlers.push ?? applyAll)(mutations);
    },
    async pull(table, after, pageSize) {
      pulls.push({ table, after, pageSize });
      return (handlers.pull ?? (() => emptyPage))(table, after, pageSize);
    },
  };
  return { transport, pushes, pulls, handlers };
}
