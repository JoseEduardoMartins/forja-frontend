import type { AuthFailure } from '@/data/auth/auth-service';

export const NEEDS_INTERNET = 'Entrar, criar conta e recuperar a senha precisam de internet.';

/** Sem conexão agora: o botão fica desativado e a tela diz o motivo (decisão 153). */
export const OFFLINE_NOW = {
  signUp: 'Sem internet. Criar conta precisa de conexão; conecte-se para continuar.',
  reset: 'Sem internet. Recuperar a senha precisa de conexão; conecte-se para continuar.',
} as const;

/** Mensagens de erro do acesso, em português. */
export const authFailureMessages: Record<AuthFailure, string> = {
  offline: 'Sem internet. Conecte-se e tente de novo.',
  invalid_credentials: 'E-mail ou senha incorretos.',
  email_taken: 'Já existe uma conta com este e-mail. Entre ou recupere a senha.',
  weak_password: 'Escolha uma senha mais forte.',
  same_password: 'A senha nova precisa ser diferente da atual.',
  invalid_email: 'Digite um e-mail válido.',
  invalid_code: 'Código incorreto ou vencido. Peça um código novo.',
  rate_limited: 'Muitas tentativas seguidas. Espere um pouco e tente de novo.',
  confirmation_pending:
    'Enviamos um e-mail para confirmar a conta. Depois de confirmar, entre com seu e-mail e senha.',
  unknown: 'Não foi possível concluir agora. Tente de novo.',
};
