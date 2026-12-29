import { z } from 'zod';

const envSchema = z.object({
  EXPO_PUBLIC_SUPABASE_URL: z.url({
    message: 'EXPO_PUBLIC_SUPABASE_URL precisa ser uma URL válida.',
  }),
  EXPO_PUBLIC_SUPABASE_ANON_KEY: z
    .string()
    .min(1, { message: 'EXPO_PUBLIC_SUPABASE_ANON_KEY é obrigatória.' }),
});

export type Env = z.infer<typeof envSchema>;

/**
 * Valida as variáveis públicas do app. Somente a chave pública (anon/publishable)
 * do Supabase entra aqui: a chave de serviço nunca vai para o aplicativo.
 */
export function parseEnv(source: Record<string, string | undefined>): Env {
  const result = envSchema.safeParse(source);
  if (!result.success) {
    const messages = result.error.issues.map((issue) => `- ${issue.message}`).join('\n');
    throw new Error(`Variáveis de ambiente inválidas:\n${messages}`);
  }
  return result.data;
}

let cached: Env | undefined;

/** Lê o ambiente do bundle. O Expo só embute `process.env.EXPO_PUBLIC_*` acessado de forma literal. */
export function getEnv(): Env {
  cached ??= parseEnv({
    EXPO_PUBLIC_SUPABASE_URL: process.env.EXPO_PUBLIC_SUPABASE_URL,
    EXPO_PUBLIC_SUPABASE_ANON_KEY: process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY,
  });
  return cached;
}
