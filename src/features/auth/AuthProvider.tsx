import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';

import type { AccountState, AuthService } from '@/data/auth/auth-service';

import type { AuthRuntime } from './runtime';

type AuthContextValue = {
  /** `null` enquanto a conta guardada ainda está sendo lida. */
  state: AccountState | null;
  service: AuthService;
  /** Há conexão agora: criar conta e recuperar a senha desativam o botão sem ela (decisão 153). */
  online: boolean;
};

const AuthContext = createContext<AuthContextValue | null>(null);

/**
 * Lê a conta guardada (sem rede), renova a sessão só com o app em primeiro plano e tenta renovar
 * quando a internet volta (SIN-28).
 */
export function AuthProvider({ runtime, children }: { runtime: AuthRuntime; children: ReactNode }) {
  const { service } = runtime;
  const [state, setState] = useState<AccountState | null>(null);
  const [online, setOnline] = useState(true);

  useEffect(() => {
    let active = true;
    const unsubscribe = service.subscribe((next) => setState(next));
    void service.restore().then((restored) => {
      if (active) setState(restored);
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, [service]);

  useEffect(
    () => runtime.watchForeground((foreground) => service.setForeground(foreground)),
    [runtime, service],
  );

  useEffect(
    () =>
      runtime.watchConnectivity((isOnline) => {
        setOnline(isOnline);
        if (isOnline) void service.renew();
      }),
    [runtime, service],
  );

  return <AuthContext.Provider value={{ state, service, online }}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth precisa estar dentro de <AuthProvider>.');
  return value;
}
