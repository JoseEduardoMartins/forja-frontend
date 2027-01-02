// Confere as variáveis de uma build do EAS antes de começar (decisão 157): o app embute o que
// estiver em EXPO_PUBLIC_*, então só pode ir o endereço https de um Supabase de verdade e a chave
// pública. A chave de serviço nunca entra no aplicativo. Devolve a lista de problemas.
const { Buffer } = require('node:buffer');

const LOCAL_HOST =
  /^(localhost|127\.\d+\.\d+\.\d+|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+|\[::1\]|.*\.local|.*\.localhost|.*\.test)$/i;

function jwtRole(key) {
  const parts = key.split('.');
  if (parts.length !== 3) return null;
  try {
    return JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')).role ?? null;
  } catch {
    return null;
  }
}

function releaseEnvProblems(env) {
  const problems = [];
  if (env.FORJA_E2E === '1') {
    problems.push('FORJA_E2E=1 é só da build das jornadas; não vale numa build do EAS.');
  }
  const url = env.EXPO_PUBLIC_SUPABASE_URL;
  if (!url) {
    problems.push('Falta EXPO_PUBLIC_SUPABASE_URL no ambiente do EAS deste perfil.');
  } else {
    let parsed = null;
    try {
      parsed = new URL(url);
    } catch {
      problems.push('EXPO_PUBLIC_SUPABASE_URL não é um endereço.');
    }
    if (parsed && parsed.protocol !== 'https:') {
      problems.push('EXPO_PUBLIC_SUPABASE_URL precisa ser https.');
    }
    if (parsed && LOCAL_HOST.test(parsed.hostname)) {
      problems.push('EXPO_PUBLIC_SUPABASE_URL aponta para um Supabase local ou de teste.');
    }
  }
  const key = env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
  if (!key) {
    problems.push('Falta EXPO_PUBLIC_SUPABASE_ANON_KEY no ambiente do EAS deste perfil.');
  } else if (key.startsWith('sb_secret_') || jwtRole(key) === 'service_role') {
    problems.push('EXPO_PUBLIC_SUPABASE_ANON_KEY é a chave de serviço; use a chave pública.');
  }
  for (const name of Object.keys(env)) {
    if (/^EXPO_PUBLIC_.*(SERVICE|SECRET)/i.test(name)) {
      problems.push(`${name} iria para dentro do app; tire o prefixo EXPO_PUBLIC_ ou a variável.`);
    }
  }
  return problems;
}

module.exports = { releaseEnvProblems };
