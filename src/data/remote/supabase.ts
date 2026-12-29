import { createClient, type SupabaseClient } from '@supabase/supabase-js';

/** Chave da sessão do Supabase no armazenamento seguro (só letras, números, `.`, `-` e `_`). */
export const AUTH_STORAGE_KEY = 'forja.auth';

export type SessionStorage = {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
};

export type SupabaseOptions = {
  url: string;
  /** Somente a chave pública (anon/publishable); a chave de serviço nunca entra no app. */
  publicKey: string;
  /** Onde a sessão fica: no app, o armazenamento seguro em pedaços (decisão 27). */
  storage: SessionStorage;
  /** Troca a rede nos testes; no app, o `fetch` do React Native. */
  fetch?: typeof fetch;
};

/**
 * Cliente do Supabase. Fora do navegador a renovação automática só roda entre `startAutoRefresh` e
 * `stopAutoRefresh`, que o app chama ao entrar e sair do primeiro plano.
 */
export function createSupabaseClient(options: SupabaseOptions): SupabaseClient {
  return createClient(options.url, options.publicKey, {
    auth: {
      storage: options.storage,
      storageKey: AUTH_STORAGE_KEY,
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: false,
    },
    ...(options.fetch ? { global: { fetch: options.fetch } } : {}),
  });
}
