import { act, fireEvent, renderRouter, screen } from 'expo-router/testing-library';

import type { AuthRuntime } from '../../src/features/auth/runtime';
import type { DataRuntime } from '../../src/features/sync/runtime';
import { fakeDataRuntime } from '../support/fake-data-runtime';
import { ANA, fakeAuthRuntime } from '../support/fake-auth-runtime';

let mockRuntime: AuthRuntime;
jest.mock('@/features/auth/runtime', () => ({ getAuthRuntime: () => mockRuntime }));
let mockData: DataRuntime;
jest.mock('@/features/sync/runtime', () => ({ getDataRuntime: () => mockData }));

type Fake = Awaited<ReturnType<typeof fakeAuthRuntime>>;

async function openApp(url: string, options: Parameters<typeof fakeAuthRuntime>[0]): Promise<Fake> {
  const fake = await fakeAuthRuntime(options);
  mockRuntime = fake.runtime;
  mockData = fakeDataRuntime().runtime;
  await renderRouter('./app', { initialUrl: url });
  await screen.findAllByRole('header');
  return fake;
}

const type = (testID: string, text: string) =>
  fireEvent.changeText(screen.getByTestId(testID), text);
const press = async (testID: string) => fireEvent.press(screen.getByTestId(testID));

describe('telas de acesso', () => {
  it('NAV-03: entrar com e-mail e senha abre a aba Hoje', async () => {
    const fake = await openApp('/sign-in', { signedIn: false });
    await type('sign-in-email', ' Ana@Exemplo.test ');
    await type('sign-in-password', ANA.password);
    await press('sign-in-submit');
    expect(await screen.findByRole('header', { name: 'Hoje' })).toBeOnTheScreen();
    expect(fake.secure.values.get('forja.account')).toBe(JSON.stringify({ userId: ANA.id }));
  });

  it('ACE-04: senha errada mostra o erro em português e não entra', async () => {
    const fake = await openApp('/sign-in', { signedIn: false });
    await type('sign-in-email', ANA.email);
    await type('sign-in-password', 'senha-errada');
    await press('sign-in-submit');
    expect(await screen.findByRole('alert')).toHaveTextContent('E-mail ou senha incorretos.');
    expect(screen).toHavePathname('/sign-in');
    expect(fake.secure.values.has('forja.account')).toBe(false);
  });

  it('ACE-01: sem internet, entrar avisa que precisa de conexão', async () => {
    const fake = await openApp('/sign-in', { signedIn: false });
    expect(
      screen.getByText('Entrar, criar conta e recuperar a senha precisam de internet.'),
    ).toBeOnTheScreen();
    await act(async () => fake.setOnline(false));
    await type('sign-in-email', ANA.email);
    await type('sign-in-password', ANA.password);
    await press('sign-in-submit');
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Sem internet. Conecte-se e tente de novo.',
    );
    expect(screen).toHavePathname('/sign-in');
  });

  it('ACE-03: senha com menos de 8 caracteres é recusada antes de ir ao servidor', async () => {
    const fake = await openApp('/sign-up', { signedIn: false });
    await type('sign-up-email', 'bia@exemplo.test');
    await type('sign-up-password', '1234567');
    await type('sign-up-confirm', '1234567');
    await press('sign-up-submit');
    expect(
      await screen.findByText('A senha precisa ter pelo menos 8 caracteres.'),
    ).toBeOnTheScreen();
    expect(fake.server.calls.some((call) => call.includes('/signup'))).toBe(false);
  });

  it('ACE-03: senhas diferentes na confirmação são recusadas', async () => {
    await openApp('/sign-up', { signedIn: false });
    await type('sign-up-email', 'bia@exemplo.test');
    await type('sign-up-password', 'senha-da-bia');
    await type('sign-up-confirm', 'senha-da-bi');
    await press('sign-up-submit');
    expect(await screen.findByText('As senhas não conferem.')).toBeOnTheScreen();
  });

  it('ACE-04: e-mail já cadastrado mostra o erro e não entra', async () => {
    await openApp('/sign-up', { signedIn: false });
    await type('sign-up-email', ANA.email);
    await type('sign-up-password', 'outra-senha-1');
    await type('sign-up-confirm', 'outra-senha-1');
    await press('sign-up-submit');
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Já existe uma conta com este e-mail. Entre ou recupere a senha.',
    );
    expect(screen).toHavePathname('/sign-up');
  });

  it('NAV-03: criar conta entra direto no app', async () => {
    await openApp('/sign-up', { signedIn: false });
    await type('sign-up-email', 'bia@exemplo.test');
    await type('sign-up-password', 'senha-da-bia');
    await type('sign-up-confirm', 'senha-da-bia');
    await press('sign-up-submit');
    expect(await screen.findByRole('header', { name: 'Hoje' })).toBeOnTheScreen();
  });

  it('ACE-05: dois toques seguidos em Entrar enviam um pedido só', async () => {
    const fake = await openApp('/sign-in', { signedIn: false });
    await type('sign-in-email', ANA.email);
    await type('sign-in-password', ANA.password);
    const release = fake.server.hold();
    await press('sign-in-submit');
    expect(screen.getByTestId('sign-in-submit')).toBeDisabled();
    await press('sign-in-submit');
    await act(async () => release());
    await screen.findByRole('header', { name: 'Hoje' });
    expect(fake.server.calls.filter((call) => call.includes('grant_type=password'))).toHaveLength(
      1,
    );
  });

  it('ACE-02: recupera a senha com o código do e-mail e entra com a senha nova', async () => {
    const fake = await openApp('/forgot-password', { signedIn: false });
    await type('reset-email', ANA.email);
    await press('reset-request-submit');
    expect(await screen.findByTestId('reset-code')).toBeOnTheScreen();

    await type('reset-code', '000000');
    await type('reset-password', 'senha-nova-da-ana');
    await type('reset-confirm', 'senha-nova-da-ana');
    await press('reset-submit');
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Código incorreto ou vencido. Peça um código novo.',
    );
    expect(fake.server.passwordOf(ANA.email)).toBe(ANA.password);

    await type('reset-code', fake.server.recoveryCode()!);
    await press('reset-submit');
    expect(await screen.findByRole('header', { name: 'Hoje' })).toBeOnTheScreen();
    expect(fake.server.passwordOf(ANA.email)).toBe('senha-nova-da-ana');
  });

  it('ACE-02: o pedido de código não revela se o e-mail tem conta', async () => {
    await openApp('/forgot-password', { signedIn: false });
    await type('reset-email', 'ninguem@exemplo.test');
    await press('reset-request-submit');
    expect(
      await screen.findByText(/Se houver uma conta com ninguem@exemplo.test/),
    ).toBeOnTheScreen();
  });

  it('ACE-06: sem internet, criar conta diz por quê e desativa o botão; a conexão volta e libera', async () => {
    const fake = await openApp('/sign-up', { signedIn: false });
    expect(screen.queryByTestId('auth-offline')).toBeNull();
    await act(async () => fake.setOnline(false));
    expect(screen.getByTestId('auth-offline')).toHaveTextContent(
      'Sem internet. Criar conta precisa de conexão; conecte-se para continuar.',
    );
    expect(screen.getByTestId('auth-offline')).toHaveProp('accessibilityRole', 'alert');
    expect(screen.getByTestId('sign-up-submit')).toBeDisabled();
    await type('sign-up-email', 'bia@exemplo.test');
    await type('sign-up-password', 'senha-da-bia');
    await type('sign-up-confirm', 'senha-da-bia');
    await press('sign-up-submit');
    expect(fake.server.calls.some((call) => call.includes('/signup'))).toBe(false);
    await act(async () => fake.setOnline(true));
    expect(screen.queryByTestId('auth-offline')).toBeNull();
    expect(screen.getByTestId('sign-up-submit')).toBeEnabled();
    await press('sign-up-submit');
    expect(await screen.findByRole('header', { name: 'Hoje' })).toBeOnTheScreen();
  });

  it('ACE-06: sem internet, recuperar a senha desativa enviar, salvar e reenviar', async () => {
    const fake = await openApp('/forgot-password', { signedIn: false });
    await act(async () => fake.setOnline(false));
    const message =
      'Sem internet. Recuperar a senha precisa de conexão; conecte-se para continuar.';
    expect(screen.getByTestId('auth-offline')).toHaveTextContent(message);
    expect(screen.getByTestId('reset-request-submit')).toBeDisabled();
    await act(async () => fake.setOnline(true));
    expect(screen.getByTestId('reset-request-submit')).toBeEnabled();
    await type('reset-email', ANA.email);
    await press('reset-request-submit');
    expect(await screen.findByTestId('reset-code')).toBeOnTheScreen();
    await act(async () => fake.setOnline(false));
    expect(screen.getByTestId('auth-offline')).toHaveTextContent(message);
    expect(screen.getByTestId('reset-submit')).toBeDisabled();
    expect(screen.getByTestId('reset-resend')).toBeDisabled();
    await act(async () => fake.setOnline(true));
    expect(screen.getByTestId('reset-submit')).toBeEnabled();
    expect(screen.getByTestId('reset-resend')).toBeEnabled();
  });

  it('SIN-28: quando o servidor recusa a renovação, pede login sem tirar a pessoa do app', async () => {
    // Token já vencido ao entrar: a próxima renovação vai ao servidor.
    const fake = await openApp('/', { signedIn: true, tokenLifetimeSeconds: -60 });
    fake.server.revokeAll();
    await act(async () => fake.setOnline(true));

    expect(await screen.findByRole('header', { name: 'Entre de novo' })).toBeOnTheScreen();
    await press('reauth-later');
    expect(await screen.findByTestId('needs-login-banner')).toBeOnTheScreen();
    expect(screen.getByRole('header', { name: 'Hoje' })).toBeOnTheScreen();
    expect(fake.secure.values.get('forja.account')).toBe(JSON.stringify({ userId: ANA.id }));

    await fireEvent.press(screen.getByRole('button', { name: 'Entrar de novo' }));
    await type('sign-in-email', ANA.email);
    await type('sign-in-password', ANA.password);
    await press('sign-in-submit');
    expect(await screen.findByRole('header', { name: 'Hoje' })).toBeOnTheScreen();
    expect(screen.queryByTestId('needs-login-banner')).toBeNull();
  });
});
