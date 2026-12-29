/**
 * @jest-environment node
 */
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { readLocalAccount } from '../../src/data/auth/local-account';
import { localDatabaseName } from '../../src/data/local/database-name';
import { openAuthDevice } from '../support/auth-device';
import { fakeAuthServer } from '../support/fake-auth-server';
import { openUserDbFile } from '../support/local-db';
import { memorySecureStore } from '../support/memory-secure-store';

const A = {
  id: '0a0a0a0a-0000-4000-8000-00000000000a',
  email: 'ana@exemplo.test',
  password: 'senha-da-ana',
};
const B = {
  id: '0b0b0b0b-0000-4000-8000-00000000000b',
  email: 'bia@exemplo.test',
  password: 'senha-da-bia',
};
const NOW = '2027-03-10T12:00:00.000Z';

describe('troca de conta no mesmo aparelho', () => {
  let dir: string;
  beforeEach(() => {
    jest.useFakeTimers({ now: new Date(NOW) });
    dir = mkdtempSync(join(tmpdir(), 'forja-contas-'));
  });
  afterEach(() => {
    jest.useRealTimers();
    rmSync(dir, { recursive: true, force: true });
  });

  const writeEnvironment = (userId: string, name: string) => {
    const { sqlite } = openUserDbFile(dir, userId);
    sqlite
      .prepare(
        `insert into training_environments (id, user_id, name, type, created_at, updated_at)
         values (?, ?, ?, 'home', ?, ?)`,
      )
      .run(`${userId.slice(0, 8)}-1111-4000-8000-000000000001`, userId, name, NOW, NOW);
    sqlite.close();
  };
  const environments = (userId: string) => {
    const { sqlite } = openUserDbFile(dir, userId);
    const rows = sqlite.prepare('select user_id, name from training_environments').all();
    sqlite.close();
    return rows;
  };

  it('SIN-13: outra pessoa entra no aparelho e não vê nem altera os dados da primeira', async () => {
    const server = fakeAuthServer();
    server.addUser(A);
    server.addUser(B);
    const secure = memorySecureStore();
    const device = openAuthDevice(secure.store, {
      url: 'http://127.0.0.1:54321',
      publicKey: 'chave-publica-de-teste',
      fetch: server.fetch,
    });

    await device.service.signIn(A.email, A.password);
    writeEnvironment(A.id, 'Casa da Ana');

    expect(await device.service.signIn(B.email, B.password)).toEqual({
      ok: true,
      state: { status: 'active', userId: B.id },
    });
    expect(await readLocalAccount(secure.store)).toEqual({ userId: B.id });
    expect(localDatabaseName(B.id)).not.toBe(localDatabaseName(A.id));

    expect(environments(B.id)).toEqual([]);
    writeEnvironment(B.id, 'Academia da Bia');

    // O arquivo de A continua lá, intacto, para quando A voltar (decisão 28).
    expect(existsSync(join(dir, localDatabaseName(A.id)))).toBe(true);
    expect(environments(A.id)).toEqual([{ user_id: A.id, name: 'Casa da Ana' }]);
    expect(environments(B.id)).toEqual([{ user_id: B.id, name: 'Academia da Bia' }]);

    // Fechar e abrir o app abre a conta de quem entrou por último.
    const reopened = openAuthDevice(secure.store, {
      url: 'http://127.0.0.1:54321',
      publicKey: 'chave-publica-de-teste',
      fetch: server.fetch,
    });
    expect(await reopened.service.restore()).toEqual({ status: 'active', userId: B.id });
  });
});
