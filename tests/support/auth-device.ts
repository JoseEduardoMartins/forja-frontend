import { createAuthService } from '../../src/data/auth/auth-service';
import { createChunkedStorage } from '../../src/data/auth/chunked-storage';
import type { KeyValueStore } from '../../src/data/auth/key-value-store';
import { createSupabaseClient } from '../../src/data/remote/supabase';

/**
 * Um "aparelho": cliente do Supabase e serviço de acesso sobre um armazenamento seguro. Criar outro
 * com o mesmo `store` equivale a fechar e abrir o app.
 */
export function openAuthDevice(
  store: KeyValueStore,
  options: { url: string; publicKey: string; fetch?: typeof fetch },
) {
  const sessionStorage = createChunkedStorage(store);
  const client = createSupabaseClient({ ...options, storage: sessionStorage });
  const service = createAuthService({ client, store, sessionStorage });
  return { client, service, sessionStorage };
}
