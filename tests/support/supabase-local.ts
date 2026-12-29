import { execFileSync } from 'node:child_process';
import { join, resolve } from 'node:path';

export type LocalSupabase = { url: string; publicKey: string; mailpitUrl: string };

const LOCAL_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]']);

/**
 * Endereço e chave PÚBLICA do Supabase local. Vem de SUPABASE_URL / SUPABASE_PUBLISHABLE_KEY /
 * MAILPIT_URL ou de `npx supabase status` no forja-backend (FORJA_BACKEND_DIR ou ../forja-backend).
 * Recusa qualquer endereço que não seja desta máquina: estes testes nunca falam com produção.
 */
export function localSupabase(): LocalSupabase {
  let url = process.env.SUPABASE_URL;
  let publicKey = process.env.SUPABASE_PUBLISHABLE_KEY;
  let mailpitUrl = process.env.MAILPIT_URL;
  if (!url || !publicKey || !mailpitUrl) {
    const backend = resolve(
      process.env.FORJA_BACKEND_DIR ?? join(__dirname, '..', '..', '..', 'forja-backend'),
    );
    const status = JSON.parse(
      execFileSync('npx', ['supabase', 'status', '-o', 'json'], { cwd: backend, encoding: 'utf8' }),
    ) as Record<string, string>;
    url ??= status.API_URL;
    publicKey ??= status.PUBLISHABLE_KEY ?? status.ANON_KEY;
    mailpitUrl ??= status.MAILPIT_URL ?? status.INBUCKET_URL;
  }
  if (!url || !publicKey || !mailpitUrl) {
    throw new Error('Supabase local não encontrado. Rode `npx supabase start` no forja-backend.');
  }
  for (const address of [url, mailpitUrl]) {
    if (!LOCAL_HOSTS.has(new URL(address).hostname)) {
      throw new Error(`Recusado: ${address} não é o Supabase local.`);
    }
  }
  return { url, publicKey, mailpitUrl };
}

/** E-mail fictício e único por execução. */
export function fakeEmail(prefix: string) {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}@exemplo.test`;
}

const wait = (ms: number) => new Promise((resolveWait) => setTimeout(resolveWait, ms));

/** Texto do último e-mail recebido pelo endereço na caixa de teste (Mailpit), ou null. */
async function lastEmailText(mailpitUrl: string, to: string): Promise<string | null> {
  const search = (await (
    await fetch(`${mailpitUrl}/api/v1/search?query=${encodeURIComponent(`to:"${to}"`)}`)
  ).json()) as { messages?: { ID: string }[] };
  const id = search.messages?.[0]?.ID;
  if (!id) return null;
  const message = (await (await fetch(`${mailpitUrl}/api/v1/message/${id}`)).json()) as {
    Text: string;
  };
  return message.Text;
}

const codeIn = (text: string | null) => (text ? (/\b(\d{6})\b/.exec(text)?.[1] ?? null) : null);

/** Código de 6 números do último e-mail recebido pelo endereço. */
export async function lastEmailCode(mailpitUrl: string, to: string): Promise<string> {
  let text: string | null = null;
  for (let attempt = 0; attempt < 50; attempt += 1) {
    text = await lastEmailText(mailpitUrl, to);
    const code = codeIn(text);
    if (code) return code;
    await wait(100);
  }
  throw new Error(
    text === null
      ? `nenhum e-mail para ${to}`
      : `o e-mail para ${to} veio sem código (modelo padrão do Supabase?): ${text.slice(0, 120)}`,
  );
}

/**
 * Espera o Auth local usar o modelo de recuperação com código. O Auth busca o modelo por HTTP no
 * Kong; logo depois do `supabase start` essa conexão é recusada e sai o modelo padrão, com link e sem
 * código. Pede recuperações para um usuário fictício até o e-mail trazer o código (até 30 s).
 */
export async function waitForRecoveryTemplate(
  supabase: LocalSupabase,
  requestReset: (email: string) => Promise<unknown>,
  signUp: (email: string) => Promise<unknown>,
): Promise<void> {
  const email = fakeEmail('aquecimento');
  await signUp(email);
  for (let attempt = 0; attempt < 30; attempt += 1) {
    await requestReset(email);
    for (let poll = 0; poll < 10; poll += 1) {
      if (codeIn(await lastEmailText(supabase.mailpitUrl, email))) return;
      await wait(100);
    }
  }
  throw new Error('o Auth local não passou a usar o modelo de recuperação com código');
}

/**
 * Comando SQL como administrador do banco LOCAL (psql em `DB_URL`), só para simular o que o app
 * não pode fazer, como publicar uma versão nova do catálogo global. Recusa banco fora desta máquina.
 */
export function localAdminSql(query: string): string {
  const backend = resolve(
    process.env.FORJA_BACKEND_DIR ?? join(__dirname, '..', '..', '..', 'forja-backend'),
  );
  const dbUrl =
    process.env.SUPABASE_DB_URL ??
    (
      JSON.parse(
        execFileSync('npx', ['supabase', 'status', '-o', 'json'], {
          cwd: backend,
          encoding: 'utf8',
        }),
      ) as Record<string, string>
    ).DB_URL;
  if (!dbUrl || !LOCAL_HOSTS.has(new URL(dbUrl).hostname)) {
    throw new Error(`Recusado: ${dbUrl} não é o banco local.`);
  }
  return execFileSync('psql', [dbUrl, '-v', 'ON_ERROR_STOP=1', '-tAc', query], {
    encoding: 'utf8',
  }).trim();
}
