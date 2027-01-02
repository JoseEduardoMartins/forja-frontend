import type { ExpoConfig } from 'expo/config';

/* eslint-disable @typescript-eslint/no-require-imports -- os arquivos de configuração são CommonJS */
const { releaseEnvProblems } = require('../../plugins/release-env') as {
  releaseEnvProblems(env: Record<string, string | undefined>): string[];
};
const appConfig = require('../../app.config') as (ctx: { config: ExpoConfig }) => ExpoConfig;
/* eslint-enable @typescript-eslint/no-require-imports */

const GOOD = {
  EXPO_PUBLIC_SUPABASE_URL: 'https://projeto-ficticio.supabase.co',
  EXPO_PUBLIC_SUPABASE_ANON_KEY: 'sb_publishable_ficticia',
};
// Os exemplos de segredo são montados em tempo de execução, como em secrets.test.ts, para este
// arquivo não conter um segredo (SEG-07).
const SECRET_KEY = `${'sb_'}${'secret_'}AbCdEfGhIjKlMnOp`;
const SERVICE_VAR = `EXPO_PUBLIC_SUPABASE_${'SERVICE'}_ROLE_KEY`;
const jwt = (role: string) =>
  [
    { alg: 'HS256', typ: 'JWT' },
    { role, iss: 'ficticio' },
  ]
    .map((part) => Buffer.from(JSON.stringify(part)).toString('base64url'))
    .join('.') + '.assinatura';

describe('variáveis de uma build do EAS (decisão 169)', () => {
  it('SEG-13: https de um Supabase de verdade e a chave pública passam', () => {
    expect(releaseEnvProblems(GOOD)).toEqual([]);
    expect(releaseEnvProblems({ ...GOOD, EXPO_PUBLIC_SUPABASE_ANON_KEY: jwt('anon') })).toEqual([]);
  });

  it.each([
    ['sem endereço', { EXPO_PUBLIC_SUPABASE_URL: undefined }, 'Falta EXPO_PUBLIC_SUPABASE_URL'],
    [
      'sem chave',
      { EXPO_PUBLIC_SUPABASE_ANON_KEY: undefined },
      'Falta EXPO_PUBLIC_SUPABASE_ANON_KEY',
    ],
    ['http', { EXPO_PUBLIC_SUPABASE_URL: 'http://projeto.supabase.co' }, 'precisa ser https'],
    ['localhost', { EXPO_PUBLIC_SUPABASE_URL: 'https://localhost:54321' }, 'local ou de teste'],
    ['127.0.0.1', { EXPO_PUBLIC_SUPABASE_URL: 'https://127.0.0.1:54321' }, 'local ou de teste'],
    ['emulador', { EXPO_PUBLIC_SUPABASE_URL: 'https://10.0.2.2:54321' }, 'local ou de teste'],
    ['rede da casa', { EXPO_PUBLIC_SUPABASE_URL: 'https://192.168.0.10' }, 'local ou de teste'],
    ['.test', { EXPO_PUBLIC_SUPABASE_URL: 'https://api.forja.test' }, 'local ou de teste'],
    ['não é endereço', { EXPO_PUBLIC_SUPABASE_URL: 'projeto' }, 'não é um endereço'],
  ])('SEG-13: recusa %s', (_name, change, message) => {
    expect(releaseEnvProblems({ ...GOOD, ...change }).join('\n')).toContain(message);
  });

  it.each([
    ['chave secreta nova', SECRET_KEY],
    ['JWT de serviço', jwt('service_role')],
  ])('SEG-07: recusa a %s no lugar da chave pública', (_name, key) => {
    expect(releaseEnvProblems({ ...GOOD, EXPO_PUBLIC_SUPABASE_ANON_KEY: key })).toEqual([
      'EXPO_PUBLIC_SUPABASE_ANON_KEY é a chave de serviço; use a chave pública.',
    ]);
  });

  it('SEG-07: recusa qualquer variável EXPO_PUBLIC_ de serviço ou segredo', () => {
    expect(releaseEnvProblems({ ...GOOD, [SERVICE_VAR]: 'x' }).join('\n')).toContain(
      `${SERVICE_VAR} iria para dentro do app`,
    );
  });

  it('SEG-13: recusa a liberação de http das jornadas numa build do EAS', () => {
    expect(releaseEnvProblems({ ...GOOD, FORJA_E2E: '1' })).toEqual([
      'FORJA_E2E=1 é só da build das jornadas; não vale numa build do EAS.',
    ]);
  });
});

describe('app.config.js', () => {
  const base: ExpoConfig = { name: 'Forja', slug: 'forja', plugins: ['expo-router'] };
  const saved = { ...process.env };
  afterEach(() => {
    process.env = { ...saved };
  });
  const withEnv = (env: Record<string, string | undefined>) => {
    process.env = { ...saved, EAS_BUILD_PROFILE: undefined, FORJA_E2E: undefined, ...env };
    return appConfig({ config: base });
  };

  it('SEG-13: numa build do EAS com variáveis ruins, a configuração para com a lista', () => {
    expect(() =>
      withEnv({
        EAS_BUILD_PROFILE: 'production',
        EXPO_PUBLIC_SUPABASE_URL: 'http://127.0.0.1:54321',
      }),
    ).toThrow(/Build production recusada:\n- .*https/);
  });

  it('SEG-13: numa build do EAS boa, a configuração fica como no app.json', () => {
    expect(withEnv({ EAS_BUILD_PROFILE: 'preview', ...GOOD })).toBe(base);
  });

  it('SEG-13: fora do EAS, só FORJA_E2E=1 acrescenta a liberação de http (decisão 161)', () => {
    expect(withEnv({ EXPO_PUBLIC_SUPABASE_URL: 'http://127.0.0.1:54321' })).toBe(base);
    expect(withEnv({ FORJA_E2E: '1' }).plugins).toEqual([
      'expo-router',
      './plugins/with-e2e-cleartext',
    ]);
  });
});
