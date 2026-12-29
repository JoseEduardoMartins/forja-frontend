import { z } from 'zod';

/** Igual ao `minimum_password_length` do Supabase (forja-backend/supabase/config.jsonc). */
export const PASSWORD_MIN_LENGTH = 8;

const email = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email({ message: 'Digite um e-mail válido.' }));

const password = z
  .string()
  .min(PASSWORD_MIN_LENGTH, `A senha precisa ter pelo menos ${PASSWORD_MIN_LENGTH} caracteres.`)
  .max(72, 'A senha pode ter no máximo 72 caracteres.');

const confirmation = <T extends { password: string; confirm: string }>(
  value: T,
  ctx: z.RefinementCtx,
) => {
  if (value.password !== value.confirm) {
    ctx.addIssue({ code: 'custom', path: ['confirm'], message: 'As senhas não conferem.' });
  }
};

export const signInSchema = z.object({
  email,
  password: z.string().min(1, 'Digite sua senha.'),
});

export const signUpSchema = z
  .object({ email, password, confirm: z.string() })
  .superRefine(confirmation);

export const resetRequestSchema = z.object({ email });

export const resetPasswordSchema = z
  .object({
    code: z
      .string()
      .trim()
      .regex(/^\d{6}$/, 'O código tem 6 números.'),
    password,
    confirm: z.string(),
  })
  .superRefine(confirmation);

export type SignInValues = z.input<typeof signInSchema>;
export type SignUpValues = z.input<typeof signUpSchema>;
export type ResetRequestValues = z.input<typeof resetRequestSchema>;
export type ResetPasswordValues = z.input<typeof resetPasswordSchema>;
