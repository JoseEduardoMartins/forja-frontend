import type { LocalDb } from './catalog';

/**
 * O que os repositórios precisam: o banco do usuário, o id dele, o relógio e o gerador de ids.
 * Relógio e ids entram de fora para os testes serem determinísticos.
 */
export type LocalContext = {
  db: LocalDb;
  userId: string;
  /** Agora, em ISO 8601 (UTC). */
  now: () => string;
  /** UUID v4 novo. */
  newId: () => string;
  /** Chamado depois de cada gravação confirmada (a sincronização agenda um envio). */
  onWrite?: () => void;
};

export type Tx = Parameters<Parameters<LocalDb['transaction']>[0]>[0];

/**
 * Grava em uma transação só: os dados e os itens da fila entram juntos ou nenhum entra (SIN-01).
 * Avisa `onWrite` só depois do commit.
 */
export function write<T>(ctx: LocalContext, fn: (tx: Tx) => T): T {
  const result = ctx.db.transaction((tx) => fn(tx));
  ctx.onWrite?.();
  return result;
}

/**
 * Várias gravações numa transação só: os repositórios criados com o contexto `inner` gravam
 * dentro dela (cada `write` deles vira um savepoint). Se algo falhar, nada fica, nem na fila.
 * Avisa `onWrite` uma vez, depois do commit.
 */
export function writeTogether<T>(ctx: LocalContext, fn: (inner: LocalContext) => T): T {
  const result = ctx.db.transaction((tx) =>
    fn({ ...ctx, db: tx as unknown as LocalDb, onWrite: undefined }),
  );
  ctx.onWrite?.();
  return result;
}
