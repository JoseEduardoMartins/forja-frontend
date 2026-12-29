import { parseEnv } from './env';

describe('parseEnv', () => {
  it('ENV-01: aceita URL e chave pública', () => {
    expect(
      parseEnv({
        EXPO_PUBLIC_SUPABASE_URL: 'http://127.0.0.1:54321',
        EXPO_PUBLIC_SUPABASE_ANON_KEY: 'public-key',
      }),
    ).toEqual({
      EXPO_PUBLIC_SUPABASE_URL: 'http://127.0.0.1:54321',
      EXPO_PUBLIC_SUPABASE_ANON_KEY: 'public-key',
    });
  });

  it('ENV-01: recusa variáveis ausentes com mensagem em português', () => {
    expect(() => parseEnv({})).toThrow(/Variáveis de ambiente inválidas/);
  });

  it('ENV-01: recusa URL inválida', () => {
    expect(() =>
      parseEnv({ EXPO_PUBLIC_SUPABASE_URL: 'não é url', EXPO_PUBLIC_SUPABASE_ANON_KEY: 'x' }),
    ).toThrow(/URL válida/);
  });
});
