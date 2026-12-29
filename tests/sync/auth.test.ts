import { readLocalAccount } from '../../src/data/auth/local-account';
import { PASSWORD_MIN_LENGTH, signUpSchema } from '../../src/features/auth/schemas';
import { AUTH_STORAGE_KEY } from '../../src/data/remote/supabase';
import { openAuthDevice } from '../support/auth-device';
import { memorySecureStore } from '../support/memory-secure-store';
import {
  fakeEmail,
  lastEmailCode,
  localSupabase,
  waitForRecoveryTemplate,
} from '../support/supabase-local';

// Acesso contra o Supabase Auth local de verdade, com usuários fictícios.
const supabase = localSupabase();
const newDevice = () => {
  const secure = memorySecureStore();
  return { ...openAuthDevice(secure.store, supabase), secure };
};

describe('acesso no Supabase local', () => {
  it('NAV-03: cria a conta e entra direto, com a conta local gravada', async () => {
    const device = newDevice();
    const email = fakeEmail('cadastro');
    const result = await device.service.signUp(email, 'senha-de-teste-1');
    expect(result.ok).toBe(true);
    const account = await readLocalAccount(device.secure.store);
    expect(result).toEqual({ ok: true, state: { status: 'active', userId: account!.userId } });
  });

  it('ACE-03: o servidor e o app recusam senha abaixo de 8 caracteres e aceitam 8', async () => {
    const short = 'x'.repeat(PASSWORD_MIN_LENGTH - 1);
    const exact = 'x'.repeat(PASSWORD_MIN_LENGTH);
    expect(
      signUpSchema.safeParse({ email: 'a@exemplo.test', password: short, confirm: short }).success,
    ).toBe(false);
    expect(
      signUpSchema.safeParse({ email: 'a@exemplo.test', password: exact, confirm: exact }).success,
    ).toBe(true);

    expect(await newDevice().service.signUp(fakeEmail('curta'), short)).toEqual({
      ok: false,
      failure: 'weak_password',
    });
    expect((await newDevice().service.signUp(fakeEmail('exata'), exact)).ok).toBe(true);
  });

  it('ACE-04: e-mail já cadastrado e senha errada dão o erro certo', async () => {
    const email = fakeEmail('repetido');
    await newDevice().service.signUp(email, 'senha-de-teste-1');
    expect(await newDevice().service.signUp(email, 'outra-senha-2')).toEqual({
      ok: false,
      failure: 'email_taken',
    });
    expect(await newDevice().service.signIn(email, 'senha-errada')).toEqual({
      ok: false,
      failure: 'invalid_credentials',
    });
  });

  it('ACE-02: recupera a senha com o código do e-mail; código errado é recusado', async () => {
    await waitForRecoveryTemplate(
      supabase,
      (email) => newDevice().service.requestPasswordReset(email),
      (email) => newDevice().service.signUp(email, 'senha-de-teste-1'),
    );
    const email = fakeEmail('recupera');
    await newDevice().service.signUp(email, 'senha-antiga-1');

    const device = newDevice();
    expect(await device.service.requestPasswordReset(email)).toEqual({ ok: true });
    const code = await lastEmailCode(supabase.mailpitUrl, email);
    const wrong = code === '000000' ? '111111' : '000000';
    expect(await device.service.resetPassword(email, wrong, 'senha-nova-123')).toEqual({
      ok: false,
      failure: 'invalid_code',
    });

    expect((await device.service.resetPassword(email, code, 'senha-nova-123')).ok).toBe(true);
    expect((await newDevice().service.signIn(email, 'senha-nova-123')).ok).toBe(true);
    expect(await newDevice().service.signIn(email, 'senha-antiga-1')).toEqual({
      ok: false,
      failure: 'invalid_credentials',
    });
  }, 60_000);

  it('SIN-28: sessão encerrada em outro aparelho pede login aqui, sem perder a conta local', async () => {
    const email = fakeEmail('revogada');
    const phone = newDevice();
    await phone.service.signUp(email, 'senha-de-teste-1');
    const userId = (await readLocalAccount(phone.secure.store))!.userId;

    // Outro aparelho sai "de todos os lugares": o servidor revoga as renovações.
    const tablet = newDevice();
    await tablet.service.signIn(email, 'senha-de-teste-1');
    await tablet.client.auth.signOut({ scope: 'global' });

    // No celular o token venceu (o tempo passou): a próxima abertura tenta renovar.
    const stored = JSON.parse((await phone.sessionStorage.getItem(AUTH_STORAGE_KEY))!) as {
      expires_at: number;
    };
    await phone.sessionStorage.setItem(
      AUTH_STORAGE_KEY,
      JSON.stringify({ ...stored, expires_at: Math.floor(Date.now() / 1000) - 60 }),
    );
    const reopened = openAuthDevice(phone.secure.store, supabase);
    await reopened.service.restore();
    expect(await reopened.service.renew()).toEqual({ status: 'needs_login', userId });
    expect(await readLocalAccount(phone.secure.store)).toEqual({ userId });

    expect(await reopened.service.signIn(email, 'senha-de-teste-1')).toEqual({
      ok: true,
      state: { status: 'active', userId },
    });
  });
});
