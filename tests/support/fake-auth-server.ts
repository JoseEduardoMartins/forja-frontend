/**
 * Servidor de autenticação falso na fronteira da rede: responde como o Supabase Auth às rotas que o
 * app usa. Serve para simular falta de internet e recusa de renovação sem depender do Supabase local
 * (esses mesmos fluxos rodam contra o servidor real em `tests/sync/`).
 */
type User = { id: string; email: string; password: string };

const API_VERSION = { 'x-supabase-api-version': '2024-01-01', 'content-type': 'application/json' };

function base64url(value: object) {
  return Buffer.from(JSON.stringify(value)).toString('base64url');
}

export function fakeAuthServer(options: { tokenLifetimeSeconds?: number } = {}) {
  const lifetime = options.tokenLifetimeSeconds ?? 3600;
  const users = new Map<string, User>();
  const refreshTokens = new Map<string, string>(); // token → id do usuário
  let online = true;
  let recovery: { email: string; code: string } | null = null;
  let nextId = 0;
  let issued = 0;
  const calls: string[] = [];
  let gate: Promise<void> | null = null;
  let refuseDeletion = false;

  const json = (status: number, body: unknown) =>
    new Response(JSON.stringify(body), { status, headers: API_VERSION });
  const error = (status: number, code: string, message: string) => json(status, { code, message });

  const session = (user: User) => {
    issued += 1;
    const nowSeconds = Math.floor(Date.now() / 1000);
    const refresh = `refresh-${issued}`;
    refreshTokens.set(refresh, user.id);
    const claims = {
      sub: user.id,
      exp: nowSeconds + 3600,
      role: 'authenticated',
      aud: 'authenticated',
    };
    return {
      access_token: `${base64url({ alg: 'HS256', typ: 'JWT' })}.${base64url(claims)}.assinatura`,
      token_type: 'bearer',
      expires_in: lifetime,
      expires_at: nowSeconds + lifetime,
      refresh_token: refresh,
      user: { id: user.id, aud: 'authenticated', role: 'authenticated', email: user.email },
    };
  };

  const fetchFn = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(
      typeof input === 'string' ? input : input instanceof URL ? input.href : input.url,
    );
    const route = `${init?.method ?? 'GET'} ${url.pathname}${url.search}`;
    calls.push(route);
    if (gate) await gate;
    if (!online) throw new TypeError('Network request failed');
    const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, string>) : {};

    if (route === 'POST /auth/v1/token?grant_type=password') {
      const user = users.get(body.email!);
      if (!user || user.password !== body.password) {
        return error(400, 'invalid_credentials', 'Invalid login credentials');
      }
      return json(200, session(user));
    }
    if (route === 'POST /auth/v1/token?grant_type=refresh_token') {
      const userId = refreshTokens.get(body.refresh_token!);
      const user = [...users.values()].find((u) => u.id === userId);
      if (!user)
        return error(
          400,
          'refresh_token_not_found',
          'Invalid Refresh Token: Refresh Token Not Found',
        );
      refreshTokens.delete(body.refresh_token!);
      return json(200, session(user));
    }
    if (route === 'POST /auth/v1/signup') {
      if (users.has(body.email!))
        return error(422, 'user_already_exists', 'User already registered');
      if ((body.password ?? '').length < 8) {
        return json(422, {
          code: 'weak_password',
          message: 'Password should be at least 8 characters.',
          weak_password: { reasons: ['length'] },
        });
      }
      nextId += 1;
      const user = {
        id: `00000000-0000-4000-8000-${String(nextId).padStart(12, '0')}`,
        email: body.email!,
        password: body.password!,
      };
      users.set(user.email, user);
      return json(200, session(user));
    }
    if (route.startsWith('POST /auth/v1/recover')) {
      // Como o servidor real: responde igual com ou sem conta.
      if (users.has(body.email!)) recovery = { email: body.email!, code: '246810' };
      return json(200, {});
    }
    if (route === 'POST /auth/v1/verify') {
      const user = users.get(body.email!);
      if (!user || !recovery || recovery.email !== body.email || recovery.code !== body.token) {
        return error(403, 'otp_expired', 'Token has expired or is invalid');
      }
      recovery = null;
      return json(200, session(user));
    }
    if (route === 'PUT /auth/v1/user') {
      const token = new Headers(init?.headers).get('authorization')?.replace('Bearer ', '') ?? '';
      const sub = (
        JSON.parse(Buffer.from(token.split('.')[1] ?? '', 'base64url').toString() || '{}') as {
          sub?: string;
        }
      ).sub;
      const user = [...users.values()].find((u) => u.id === sub);
      if (!user) return error(401, 'bad_jwt', 'invalid JWT');
      if ((body.password ?? '').length < 8)
        return error(422, 'weak_password', 'Password should be at least 8 characters.');
      user.password = body.password!;
      return json(200, {
        id: user.id,
        aud: 'authenticated',
        role: 'authenticated',
        email: user.email,
      });
    }
    if (route === 'POST /rest/v1/rpc/delete_my_account') {
      // Como a função do banco: apaga quem chama, pelo token.
      const token = new Headers(init?.headers).get('authorization')?.replace('Bearer ', '') ?? '';
      const sub = (
        JSON.parse(Buffer.from(token.split('.')[1] ?? '', 'base64url').toString() || '{}') as {
          sub?: string;
        }
      ).sub;
      const user = [...users.values()].find((u) => u.id === sub);
      if (!user || refuseDeletion)
        return json(500, { code: 'XX000', message: 'erro interno', details: null, hint: null });
      users.delete(user.email);
      for (const [refresh, id] of refreshTokens) if (id === user.id) refreshTokens.delete(refresh);
      return new Response(null, { status: 204 });
    }
    if (route.startsWith('POST /auth/v1/logout')) return new Response(null, { status: 204 });
    return error(404, 'not_found', `rota sem resposta no servidor falso: ${route}`);
  };

  return {
    fetch: fetchFn as typeof fetch,
    calls,
    addUser: (user: User) => users.set(user.email, { ...user }),
    passwordOf: (email: string) => users.get(email)?.password,
    /** Código do último e-mail de recuperação, como se a pessoa abrisse a caixa de entrada. */
    recoveryCode: () => recovery?.code ?? null,
    setOnline: (value: boolean) => {
      online = value;
    },
    /** Segura as respostas até chamar a função devolvida, como uma rede lenta. */
    hold: () => {
      let release!: () => void;
      gate = new Promise<void>((resolve) => {
        release = () => {
          gate = null;
          resolve();
        };
      });
      return release;
    },
    /** A conta ainda existe no servidor? */
    hasUser: (email: string) => users.has(email),
    /** A próxima exclusão de conta falha no servidor. */
    refuseDeletion: (value = true) => {
      refuseDeletion = value;
    },
    /** Revoga todas as renovações, como uma troca de senha em outro aparelho. */
    revokeAll: () => refreshTokens.clear(),
  };
}
