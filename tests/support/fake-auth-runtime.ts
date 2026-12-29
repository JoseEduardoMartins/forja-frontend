import type { AuthRuntime } from '../../src/features/auth/runtime';
import { openAuthDevice } from './auth-device';
import { fakeAuthServer } from './fake-auth-server';
import { memorySecureStore } from './memory-secure-store';

export const ANA = {
  id: '0a0a0a0a-0000-4000-8000-00000000000a',
  email: 'ana@exemplo.test',
  password: 'senha-da-ana',
};

/**
 * O acesso do app com servidor falso, armazenamento seguro em memória e rede e primeiro plano
 * controlados pelo teste. O serviço de acesso é o de verdade.
 */
export async function fakeAuthRuntime(options: {
  signedIn: boolean;
  tokenLifetimeSeconds?: number;
}) {
  const server = fakeAuthServer({ tokenLifetimeSeconds: options.tokenLifetimeSeconds });
  server.addUser(ANA);
  const secure = memorySecureStore();
  const device = openAuthDevice(secure.store, {
    url: 'http://127.0.0.1:54321',
    publicKey: 'chave-publica-de-teste',
    fetch: server.fetch,
  });
  if (options.signedIn) {
    const result = await device.service.signIn(ANA.email, ANA.password);
    if (!result.ok) throw new Error('não entrou no servidor falso');
  }

  const connectivity = new Set<(online: boolean) => void>();
  const foreground = new Set<(active: boolean) => void>();
  const runtime: AuthRuntime = {
    service: device.service,
    watchConnectivity(listener) {
      connectivity.add(listener);
      return () => connectivity.delete(listener);
    },
    watchForeground(listener) {
      foreground.add(listener);
      return () => foreground.delete(listener);
    },
  };

  return {
    runtime,
    server,
    secure,
    device,
    /** Liga ou desliga a internet e avisa o app, como o sistema faria. */
    setOnline(online: boolean) {
      server.setOnline(online);
      connectivity.forEach((listener) => listener(online));
    },
  };
}
