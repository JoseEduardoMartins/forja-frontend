import {
  isAuthError,
  isAuthRetryableFetchError,
  type Session,
  type SupabaseClient,
} from '@supabase/supabase-js';

import { AUTH_STORAGE_KEY, type SessionStorage } from '../remote/supabase';
import type { KeyValueStore } from './key-value-store';
import { clearLocalAccount, readLocalAccount, writeLocalAccount } from './local-account';

/**
 * Estado de acesso do aparelho.
 * - `signed_out`: nenhuma conta neste aparelho; só as telas de acesso.
 * - `active`: há conta local e sessão guardada, mesmo vencida; o app funciona offline (SIN-12).
 * - `needs_login`: o servidor recusou a renovação; o app continua com os dados locais e pede login
 *   para voltar a sincronizar, sem apagar nada (SIN-28).
 */
export type AccountState =
  | { status: 'signed_out' }
  | { status: 'active'; userId: string }
  | { status: 'needs_login'; userId: string };

export type AuthFailure =
  | 'offline'
  | 'invalid_credentials'
  | 'email_taken'
  | 'weak_password'
  | 'same_password'
  | 'invalid_email'
  | 'invalid_code'
  | 'rate_limited'
  | 'confirmation_pending'
  | 'unknown';

export type AuthResult = { ok: true; state: AccountState } | { ok: false; failure: AuthFailure };

export function toAuthFailure(error: unknown): AuthFailure {
  if (isAuthRetryableFetchError(error) || error instanceof TypeError) return 'offline';
  if (!isAuthError(error)) return 'unknown';
  switch (error.code) {
    case 'invalid_credentials':
      return 'invalid_credentials';
    case 'user_already_exists':
    case 'email_exists':
      return 'email_taken';
    case 'weak_password':
      return 'weak_password';
    case 'same_password':
      return 'same_password';
    case 'email_address_invalid':
    case 'validation_failed':
      return 'invalid_email';
    case 'otp_expired':
      return 'invalid_code';
    case 'over_email_send_rate_limit':
    case 'over_request_rate_limit':
      return 'rate_limited';
    case 'email_not_confirmed':
      return 'confirmation_pending';
    default:
      return 'unknown';
  }
}

type Deps = {
  client: SupabaseClient;
  /** Onde fica a conta local (o armazenamento seguro). */
  store: KeyValueStore;
  /** O mesmo armazenamento de sessão passado ao cliente do Supabase. */
  sessionStorage: SessionStorage;
};

function sessionUserId(raw: string | null): string | null {
  if (raw === null) return null;
  try {
    const parsed = JSON.parse(raw) as { user?: { id?: unknown } };
    return typeof parsed.user?.id === 'string' ? parsed.user.id : null;
  } catch {
    return null;
  }
}

export function createAuthService({ client, store, sessionStorage }: Deps) {
  let state: AccountState = { status: 'signed_out' };
  let signingOut = false;
  const listeners = new Set<(state: AccountState) => void>();

  const setState = (next: AccountState) => {
    const same =
      next.status === state.status &&
      ('userId' in next ? next.userId : null) === ('userId' in state ? state.userId : null);
    state = next;
    if (!same) listeners.forEach((listener) => listener(state));
    return state;
  };

  const storedUserId = async () => sessionUserId(await sessionStorage.getItem(AUTH_STORAGE_KEY));

  /** A conta local passa a ser a do usuário da sessão (decisão 28: outra conta, outro banco). */
  const activate = async (session: Session) => {
    await writeLocalAccount(store, { userId: session.user.id });
    return setState({ status: 'active', userId: session.user.id.toLowerCase() });
  };

  client.auth.onAuthStateChange((event, session) => {
    if (event === 'SIGNED_OUT' && state.status === 'active' && !signingOut) {
      // A biblioteca só remove a sessão quando o servidor recusa a renovação de um token vencido;
      // a falta de rede mantém a sessão. Os dados locais ficam como estão.
      setState({ status: 'needs_login', userId: state.userId });
    } else if (
      session &&
      (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED') &&
      state.status === 'needs_login' &&
      session.user.id.toLowerCase() === state.userId
    ) {
      setState({ status: 'active', userId: state.userId });
    }
  });

  return {
    getState: () => state,

    subscribe(listener: (state: AccountState) => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },

    /** Lê a conta e a sessão guardadas, sem rede: abre o app mesmo offline com o token vencido. */
    async restore(): Promise<AccountState> {
      const account = await readLocalAccount(store);
      if (!account) return setState({ status: 'signed_out' });
      const userId = await storedUserId();
      if (userId && userId.toLowerCase() !== account.userId) {
        await writeLocalAccount(store, { userId });
        return setState({ status: 'active', userId: userId.toLowerCase() });
      }
      return setState({ status: userId ? 'active' : 'needs_login', userId: account.userId });
    },

    /**
     * Ao voltar a internet: renova a sessão. Falha de rede não muda nada; se o servidor recusar e a
     * sessão for removida, pede login sem tocar nos dados locais.
     */
    async renew(): Promise<AccountState> {
      if (state.status === 'signed_out') return state;
      const { userId } = state;
      const { error } = await client.auth.refreshSession();
      if (error && isAuthRetryableFetchError(error)) return state;
      const stored = await storedUserId();
      return setState(
        stored && stored.toLowerCase() === userId
          ? { status: 'active', userId }
          : { status: 'needs_login', userId },
      );
    },

    async signIn(email: string, password: string): Promise<AuthResult> {
      const { data, error } = await client.auth.signInWithPassword({ email, password });
      if (error || !data.session) return { ok: false, failure: toAuthFailure(error) };
      return { ok: true, state: await activate(data.session) };
    },

    async signUp(email: string, password: string): Promise<AuthResult> {
      const { data, error } = await client.auth.signUp({ email, password });
      if (error) return { ok: false, failure: toAuthFailure(error) };
      // Com confirmação de e-mail ligada no servidor, a conta nasce sem sessão.
      if (!data.session) return { ok: false, failure: 'confirmation_pending' };
      return { ok: true, state: await activate(data.session) };
    },

    /** Envia o código de recuperação. Não diz se o e-mail tem conta. */
    async requestPasswordReset(
      email: string,
    ): Promise<{ ok: true } | { ok: false; failure: AuthFailure }> {
      const { error } = await client.auth.resetPasswordForEmail(email);
      return error ? { ok: false, failure: toAuthFailure(error) } : { ok: true };
    },

    /** Confere o código do e-mail e grava a senha nova; em seguida o usuário já está conectado. */
    async resetPassword(email: string, code: string, password: string): Promise<AuthResult> {
      const verified = await client.auth.verifyOtp({ email, token: code, type: 'recovery' });
      if (verified.error || !verified.data.session) {
        const failure = toAuthFailure(verified.error);
        return { ok: false, failure: failure === 'unknown' ? 'invalid_code' : failure };
      }
      const updated = await client.auth.updateUser({ password });
      if (updated.error) {
        // O código já foi usado: sem a senha nova, a pessoa pede outro código.
        await client.auth.signOut({ scope: 'local' });
        return { ok: false, failure: toAuthFailure(updated.error) };
      }
      return { ok: true, state: await activate(verified.data.session) };
    },

    /**
     * Sai da conta neste aparelho: encerra a sessão local (também sem internet) e apaga a conta
     * local. Quem chama apaga antes o banco do usuário (decisão 21). Outros aparelhos continuam
     * conectados.
     */
    async signOut(): Promise<void> {
      signingOut = true;
      try {
        // Sem internet a biblioteca devolve erro e mantém a sessão: por isso ela é apagada abaixo.
        await client.auth.signOut({ scope: 'local' }).catch(() => undefined);
        await sessionStorage.removeItem(AUTH_STORAGE_KEY);
        await clearLocalAccount(store);
        setState({ status: 'signed_out' });
      } finally {
        signingOut = false;
      }
    },

    /**
     * Exclui a conta no servidor (decisão 151): a função `delete_my_account` apaga o usuário e, pelas
     * chaves estrangeiras, todos os dados dele. Só com internet; quem chama apaga o aparelho depois.
     */
    async deleteAccount(): Promise<{ ok: true } | { ok: false; failure: 'offline' | 'unknown' }> {
      const { error } = await client.rpc('delete_my_account');
      if (!error) return { ok: true };
      // Sem conexão, o PostgREST devolve o erro do fetch, sem código.
      const offline = !error.code && /^(TypeError|FetchError|AbortError)\b/.test(error.message);
      return { ok: false, failure: offline ? 'offline' : 'unknown' };
    },

    /** Liga a renovação automática só com o app em primeiro plano. */
    setForeground(active: boolean) {
      void (active ? client.auth.startAutoRefresh() : client.auth.stopAutoRefresh());
    },
  };
}

export type AuthService = ReturnType<typeof createAuthService>;
