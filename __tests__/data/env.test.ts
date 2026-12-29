import { parseEnv } from '@/data/remote/env';

describe('parseEnv', () => {
  it('aceita URL e chave pública', () => {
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

  it('recusa variáveis ausentes com mensagem em português', () => {
    expect(() => parseEnv({})).toThrow(/Variáveis de ambiente inválidas/);
  });

  it('recusa URL inválida', () => {
    expect(() =>
      parseEnv({ EXPO_PUBLIC_SUPABASE_URL: 'não é url', EXPO_PUBLIC_SUPABASE_ANON_KEY: 'x' }),
    ).toThrow(/URL válida/);
  });
});
