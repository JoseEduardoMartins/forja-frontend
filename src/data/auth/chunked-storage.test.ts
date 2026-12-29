import * as fc from 'fast-check';

import { CHUNK_BYTES, createChunkedStorage, splitUtf8 } from './chunked-storage';
import { SECURE_KEY, type KeyValueStore } from './key-value-store';

const bytes = (text: string) => new TextEncoder().encode(text).length;

/** Armazenamento seguro em memória com os limites do aparelho: 2048 bytes e chaves restritas. */
function memorySecureStore(options: { failOnWrite?: number } = {}) {
  const values = new Map<string, string>();
  let writes = 0;
  const store: KeyValueStore = {
    getItemAsync: async (key) => values.get(key) ?? null,
    setItemAsync: async (key, value) => {
      writes += 1;
      if (options.failOnWrite === writes) throw new Error('app fechado no meio da gravação');
      if (!SECURE_KEY.test(key)) throw new Error(`chave inválida: ${key}`);
      if (bytes(value) > 2048) throw new Error('valor acima de 2048 bytes');
      values.set(key, value);
    },
    deleteItemAsync: async (key) => {
      values.delete(key);
    },
  };
  return { store, values };
}

const bigSession = JSON.stringify({
  access_token: 'a'.repeat(1400),
  refresh_token: 'r'.repeat(40),
  user: {
    id: '6f1b6c1e-6d2a-4c7e-9a43-3d8f2b7c5e10',
    user_metadata: { nome: 'João Ação 💪'.repeat(60) },
  },
});

describe('armazenamento seguro em pedaços', () => {
  it('SEG-10: guarda uma sessão maior que o limite do aparelho e devolve igual', async () => {
    const { store, values } = memorySecureStore();
    const storage = createChunkedStorage(store);
    expect(bytes(bigSession)).toBeGreaterThan(2048);
    await storage.setItem('forja.auth', bigSession);
    expect(await storage.getItem('forja.auth')).toBe(bigSession);
    for (const value of values.values()) {
      expect(bytes(value)).toBeLessThanOrEqual(CHUNK_BYTES);
    }
    expect(values.size).toBeGreaterThan(2);
  });

  it('SEG-10: sobrescrever com um valor menor não deixa pedaços antigos', async () => {
    const { store, values } = memorySecureStore();
    const storage = createChunkedStorage(store);
    await storage.setItem('forja.auth', bigSession);
    await storage.setItem('forja.auth', '{"curto":true}');
    expect(await storage.getItem('forja.auth')).toBe('{"curto":true}');
    expect([...values.keys()].sort()).toEqual(['forja.auth', 'forja.auth.1.0']);
  });

  it('SEG-10: remover apaga a sessão e todos os pedaços', async () => {
    const { store, values } = memorySecureStore();
    const storage = createChunkedStorage(store);
    await storage.setItem('forja.auth', bigSession);
    await storage.removeItem('forja.auth');
    expect(await storage.getItem('forja.auth')).toBeNull();
    expect(values.size).toBe(0);
  });

  it('SEG-10: se a gravação for interrompida, continua valendo a sessão anterior inteira', async () => {
    const { store } = memorySecureStore({ failOnWrite: 4 });
    const storage = createChunkedStorage(store);
    await storage.setItem('forja.auth', '{"antiga":true}'); // gravações 1 e 2; a 4ª é um pedaço da nova
    await expect(storage.setItem('forja.auth', bigSession)).rejects.toThrow();
    expect(await storage.getItem('forja.auth')).toBe('{"antiga":true}');
  });

  it('SEG-10: recusa chave que o armazenamento seguro não aceita', async () => {
    const storage = createChunkedStorage(memorySecureStore().store);
    await expect(storage.setItem('sb:auth/token', 'x')).rejects.toThrow('chave inválida');
  });

  it('SEG-10: qualquer texto volta igual e nenhum pedaço passa do limite', async () => {
    await fc.assert(
      fc.asyncProperty(fc.string({ unit: 'binary', maxLength: 6000 }), async (text) => {
        const { store, values } = memorySecureStore();
        const storage = createChunkedStorage(store);
        await storage.setItem('forja.auth', text);
        expect(await storage.getItem('forja.auth')).toBe(text);
        for (const value of values.values()) {
          expect(bytes(value)).toBeLessThanOrEqual(CHUNK_BYTES);
        }
      }),
      { numRuns: 100 },
    );
  });

  it('SEG-10: a divisão não parte caracteres de vários bytes', () => {
    const parts = splitUtf8('💪'.repeat(10), 9);
    expect(parts.join('')).toBe('💪'.repeat(10));
    expect(parts.every((p) => bytes(p) <= 9)).toBe(true);
  });
});
