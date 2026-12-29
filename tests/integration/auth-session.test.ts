/**
 * @jest-environment node
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { readLocalAccount } from '../../src/data/auth/local-account';
import { AUTH_STORAGE_KEY } from '../../src/data/remote/supabase';
import { openAuthDevice } from '../support/auth-device';
import { fakeAuthServer } from '../support/fake-auth-server';
import { openUserDbFile } from '../support/local-db';
import { memorySecureStore } from '../support/memory-secure-store';

const A = {
  id: '0a0a0a0a-0000-4000-8000-00000000000a',
  email: 'ana@exemplo.test',
  password: 'senha-da-ana',
};
const NOW = new Date('2027-03-10T12:00:00.000Z');
const HOURS = 3600_000;

/** A biblioteca repete a renovação com espera crescente por até 30 s: o relógio falso avança. */
async function settle<T>(promise: Promise<T>): Promise<T> {
  await jest.advanceTimersByTimeAsync(31_000);
  return promise;
}

describe('sessão e conta local', () => {
  let dir: string;
  let server: ReturnType<typeof fakeAuthServer>;
  let secure: ReturnType<typeof memorySecureStore>;
  const open = () =>
    openAuthDevice(secure.store, {
      url: 'http://127.0.0.1:54321',
      publicKey: 'chave-publica-de-teste',
      fetch: server.fetch,
    });

  /** Um item pendente na fila do banco local de A, como uma alteração ainda não enviada. */
  const addPending = () => {
    const { sqlite } = openUserDbFile(dir, A.id);
    sqlite
      .prepare(
        `insert into sync_outbox (mutation_id, table_name, row_id, operation, payload, created_at)
         values ('m-1', 'profiles', ?, 'upsert', '{"name":"Ana"}', ?)`,
      )
      .run(JSON.stringify([A.id]), NOW.toISOString());
    sqlite.close();
  };
  const pending = () => {
    const { sqlite } = openUserDbFile(dir, A.id);
    const rows = sqlite.prepare('select mutation_id from sync_outbox').all();
    sqlite.close();
    return rows;
  };

  beforeEach(async () => {
    jest.useFakeTimers({ now: NOW });
    dir = mkdtempSync(join(tmpdir(), 'forja-auth-'));
    server = fakeAuthServer();
    server.addUser(A);
    secure = memorySecureStore();
    const first = open();
    await first.service.restore();
    const result = await first.service.signIn(A.email, A.password);
    expect(result).toEqual({ ok: true, state: { status: 'active', userId: A.id } });
    addPending();
  });

  afterEach(() => {
    jest.useRealTimers();
    rmSync(dir, { recursive: true, force: true });
  });

  it('SIN-12: sem internet e com o token vencido, o app abre na conta e mantém a sessão e as pendências', async () => {
    jest.setSystemTime(NOW.getTime() + 2 * HOURS);
    server.setOnline(false);

    const device = open(); // fechar e abrir o app
    expect(await device.service.restore()).toEqual({ status: 'active', userId: A.id });
    expect(await settle(device.service.renew())).toEqual({ status: 'active', userId: A.id });

    expect(await device.sessionStorage.getItem(AUTH_STORAGE_KEY)).not.toBeNull();
    expect(pending()).toEqual([{ mutation_id: 'm-1' }]);
  });

  it('SIN-28: ao voltar a internet, renova a sessão', async () => {
    jest.setSystemTime(NOW.getTime() + 2 * HOURS);
    server.setOnline(false);
    const device = open();
    await device.service.restore();
    await settle(device.service.renew());

    server.setOnline(true);
    jest.setSystemTime(NOW.getTime() + 3 * HOURS); // passa a pausa da biblioteca após uma falha
    expect(await settle(device.service.renew())).toEqual({ status: 'active', userId: A.id });

    const stored = JSON.parse((await device.sessionStorage.getItem(AUTH_STORAGE_KEY))!) as {
      expires_at: number;
    };
    expect(stored.expires_at * 1000).toBeGreaterThan(Date.now());
    expect(
      server.calls.filter((c) => c.includes('grant_type=refresh_token')).length,
    ).toBeGreaterThan(0);
  });

  it('SIN-28: se o servidor recusar a renovação, pede login sem apagar as pendências', async () => {
    jest.setSystemTime(NOW.getTime() + 2 * HOURS);
    server.revokeAll();

    const device = open();
    const seen: string[] = [];
    device.service.subscribe((state) => seen.push(state.status));
    await device.service.restore();
    await settle(device.client.auth.getSession());

    expect(device.service.getState()).toEqual({ status: 'needs_login', userId: A.id });
    expect(await readLocalAccount(secure.store)).toEqual({ userId: A.id });
    expect(pending()).toEqual([{ mutation_id: 'm-1' }]);

    // Mesmo depois de fechar e abrir, sem internet, os dados de A continuam acessíveis.
    server.setOnline(false);
    expect(await open().service.restore()).toEqual({ status: 'needs_login', userId: A.id });

    server.setOnline(true);
    const again = await device.service.signIn(A.email, A.password);
    expect(again).toEqual({ ok: true, state: { status: 'active', userId: A.id } });
    expect(seen).toContain('needs_login');
    expect(pending()).toEqual([{ mutation_id: 'm-1' }]);
  });

  it('SIN-28: falha de rede ao renovar não pede login', async () => {
    jest.setSystemTime(NOW.getTime() + 2 * HOURS);
    server.setOnline(false);
    const device = open();
    await device.service.restore();
    expect(await settle(device.service.renew())).toEqual({ status: 'active', userId: A.id });
    expect(await settle(device.service.renew())).toEqual({ status: 'active', userId: A.id });
  });

  it('SEG-10: a sessão fica só no armazenamento seguro, em pedaços dentro do limite', async () => {
    const keys = [...secure.values.keys()];
    expect(keys.every((key) => key.startsWith('forja.'))).toBe(true);
    expect(keys).toEqual(expect.arrayContaining(['forja.account', AUTH_STORAGE_KEY]));
    for (const value of secure.values.values()) {
      expect(Buffer.byteLength(value)).toBeLessThanOrEqual(2048);
    }
    const stored = JSON.parse((await open().sessionStorage.getItem(AUTH_STORAGE_KEY))!) as {
      refresh_token: string;
    };
    expect(stored.refresh_token).toMatch(/^refresh-/);
    // A conta local guarda só o id: nada de e-mail nem token.
    expect(secure.values.get('forja.account')).toBe(JSON.stringify({ userId: A.id }));
  });

  it('ACE-04: e-mail ou senha errados dão erro e não criam conta local', async () => {
    const other = memorySecureStore();
    const device = openAuthDevice(other.store, {
      url: 'http://127.0.0.1:54321',
      publicKey: 'chave-publica-de-teste',
      fetch: server.fetch,
    });
    expect(await device.service.signIn(A.email, 'senha-errada')).toEqual({
      ok: false,
      failure: 'invalid_credentials',
    });
    expect(await device.service.restore()).toEqual({ status: 'signed_out' });
    expect(other.values.size).toBe(0);
  });

  it('ACE-01: entrar pela primeira vez sem internet avisa e não cria conta local', async () => {
    const other = memorySecureStore();
    const device = openAuthDevice(other.store, {
      url: 'http://127.0.0.1:54321',
      publicKey: 'chave-publica-de-teste',
      fetch: server.fetch,
    });
    server.setOnline(false);
    expect(await device.service.signIn(A.email, A.password)).toEqual({
      ok: false,
      failure: 'offline',
    });
    expect(await device.service.signUp('nova@exemplo.test', 'senha-nova-1')).toEqual({
      ok: false,
      failure: 'offline',
    });
    expect(await device.service.requestPasswordReset(A.email)).toEqual({
      ok: false,
      failure: 'offline',
    });
    expect(await device.service.restore()).toEqual({ status: 'signed_out' });
    expect(other.values.size).toBe(0);
  });
});
