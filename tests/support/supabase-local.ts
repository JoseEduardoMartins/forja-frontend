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

/** Código de 6 números do último e-mail recebido pelo endereço, na caixa de teste (Mailpit). */
export async function lastEmailCode(mailpitUrl: string, to: string): Promise<string> {
  for (let attempt = 0; attempt < 50; attempt += 1) {
    const search = (await (
      await fetch(`${mailpitUrl}/api/v1/search?query=${encodeURIComponent(`to:"${to}"`)}`)
    ).json()) as { messages?: { ID: string }[] };
    const id = search.messages?.[0]?.ID;
    if (id) {
      const message = (await (await fetch(`${mailpitUrl}/api/v1/message/${id}`)).json()) as {
        Text: string;
      };
      const code = /\b(\d{6})\b/.exec(message.Text)?.[1];
      if (code) return code;
    }
    await new Promise((resolveWait) => setTimeout(resolveWait, 100));
  }
  throw new Error(`nenhum e-mail com código para ${to}`);
}
