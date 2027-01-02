// Gera o bundle de produção (expo export, Android e iOS) com um Supabase fictício e confere o que
// foi embutido: o endereço dado está lá, e nenhum sinal de chave de serviço ou de Supabase local.
//   npm run check:bundle
// Não conecta a nenhum Supabase (decisão 157). O bundle fica numa pasta temporária.
import { Buffer } from 'node:buffer';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const URL = 'https://projeto-ficticio.supabase.co';
const KEY = 'sb_publishable_chave_ficticia_do_bundle';
// A biblioteca do Supabase traz o prefixo `sb_secret_` no código (para saber como mandar a chave):
// o que não pode existir é uma chave com o prefixo e o corpo, ou um JWT com o papel de serviço.
const FORBIDDEN = [
  ['chave de serviço', /sb_secret_[A-Za-z0-9]{16,}/],
  ['Supabase local', /127\.0\.0\.1:5432\d|localhost:5432\d|10\.0\.2\.2/],
  ['liberação das jornadas', /usesCleartextTraffic/],
];

/** Papéis dos JWTs embutidos (a chave antiga do Supabase é um JWT com `role`). */
function jwtRoles(text) {
  return [...text.matchAll(/eyJ[A-Za-z0-9_-]{8,}\.(eyJ[A-Za-z0-9_-]{8,})\.[A-Za-z0-9_-]{8,}/g)].map(
    (m) => {
      try {
        return JSON.parse(Buffer.from(m[1], 'base64url').toString('utf8')).role ?? null;
      } catch {
        return null;
      }
    },
  );
}

const files = (dir) =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : [path];
  });

const out = mkdtempSync(join(tmpdir(), 'forja-bundle-'));
let failed = false;
try {
  for (const platform of ['android', 'ios']) {
    const dir = join(out, platform);
    const run = spawnSync('npx', ['expo', 'export', '--platform', platform, '--output-dir', dir], {
      encoding: 'utf8',
      env: {
        ...process.env,
        CI: '1',
        NODE_ENV: 'production',
        EXPO_PUBLIC_SUPABASE_URL: URL,
        EXPO_PUBLIC_SUPABASE_ANON_KEY: KEY,
        FORJA_E2E: '',
      },
    });
    if (run.status !== 0) {
      console.error(`${platform}: expo export falhou\n${run.stderr.slice(-2000)}`);
      failed = true;
      continue;
    }
    const bundles = files(dir).filter((f) => /\.(hbc|js)$/.test(f));
    const text = bundles.map((f) => readFileSync(f).toString('latin1')).join('\n');
    const size = bundles.reduce((sum, f) => sum + statSync(f).size, 0);
    const problems = [];
    if (bundles.length === 0) problems.push('nenhum bundle gerado');
    if (!text.includes(URL)) problems.push('o endereço do Supabase não está no bundle');
    if (!text.includes(KEY)) problems.push('a chave pública não está no bundle');
    for (const [name, pattern] of FORBIDDEN) {
      if (pattern.test(text)) problems.push(`${name} no bundle`);
    }
    if (jwtRoles(text).includes('service_role')) problems.push('JWT de serviço no bundle');
    console.warn(
      `${problems.length === 0 ? 'ok ' : 'FALHOU'} ${platform}: ${(size / 1024 / 1024).toFixed(1)} MB` +
        (problems.length ? ` — ${problems.join('; ')}` : ''),
    );
    if (problems.length) failed = true;
  }
} finally {
  rmSync(out, { recursive: true, force: true });
}
process.exit(failed ? 1 : 0);
