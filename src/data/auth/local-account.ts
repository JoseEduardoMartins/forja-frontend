import type { KeyValueStore } from './key-value-store';

const ACCOUNT_KEY = 'forja.account';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/**
 * Conta local: o último usuário que entrou neste aparelho (decisão 28). É ela, e não a validade do
 * token, que abre o banco local, então o app funciona offline mesmo com o token vencido. Guarda só o
 * id, no armazenamento seguro.
 */
export type LocalAccount = { userId: string };

export async function readLocalAccount(store: KeyValueStore): Promise<LocalAccount | null> {
  const raw = await store.getItemAsync(ACCOUNT_KEY);
  if (raw === null) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<LocalAccount>;
    if (typeof parsed.userId === 'string' && UUID.test(parsed.userId)) {
      return { userId: parsed.userId };
    }
  } catch {
    // valor ilegível: tratado como sem conta
  }
  return null;
}

export async function writeLocalAccount(store: KeyValueStore, account: LocalAccount) {
  await store.setItemAsync(ACCOUNT_KEY, JSON.stringify({ userId: account.userId.toLowerCase() }));
}

export async function clearLocalAccount(store: KeyValueStore) {
  await store.deleteItemAsync(ACCOUNT_KEY);
}
