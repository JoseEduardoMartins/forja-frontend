import { createAuthService, type AuthService } from '@/data/auth/auth-service';
import { createChunkedStorage } from '@/data/auth/chunked-storage';
import { secureStore } from '@/data/auth/secure-store';
import { watchConnectivity } from '@/data/device/connectivity';
import { watchForeground } from '@/data/device/foreground';
import { getEnv } from '@/data/remote/env';
import { createSupabaseClient } from '@/data/remote/supabase';

/** O que o acesso precisa do aparelho. Nos testes entra uma versão com servidor e rede falsos. */
export type AuthRuntime = {
  service: AuthService;
  watchForeground(listener: (active: boolean) => void): () => void;
  watchConnectivity(listener: (online: boolean) => void): () => void;
};

let runtime: AuthRuntime | undefined;

/** Um único cliente do Supabase e um único serviço de acesso no app. */
export function getAuthRuntime(): AuthRuntime {
  if (!runtime) {
    const env = getEnv();
    const sessionStorage = createChunkedStorage(secureStore);
    const client = createSupabaseClient({
      url: env.EXPO_PUBLIC_SUPABASE_URL,
      publicKey: env.EXPO_PUBLIC_SUPABASE_ANON_KEY,
      storage: sessionStorage,
    });
    runtime = {
      service: createAuthService({ client, store: secureStore, sessionStorage }),
      watchForeground,
      watchConnectivity,
    };
  }
  return runtime;
}
