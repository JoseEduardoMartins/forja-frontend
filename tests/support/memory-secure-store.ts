import type { KeyValueStore } from '../../src/data/auth/key-value-store';
import { SECURE_KEY } from '../../src/data/auth/key-value-store';

/** Armazenamento seguro em memória com os limites do aparelho (2048 bytes, chaves restritas). */
export function memorySecureStore() {
  const values = new Map<string, string>();
  const store: KeyValueStore = {
    getItemAsync: async (key) => values.get(key) ?? null,
    setItemAsync: async (key, value) => {
      if (!SECURE_KEY.test(key)) throw new Error(`chave inválida: ${key}`);
      if (Buffer.byteLength(value, 'utf8') > 2048) throw new Error('valor acima de 2048 bytes');
      values.set(key, value);
    },
    deleteItemAsync: async (key) => {
      values.delete(key);
    },
  };
  return { store, values };
}
