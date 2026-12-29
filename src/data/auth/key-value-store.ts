/**
 * Armazenamento chave-valor assíncrono com a forma do `expo-secure-store`. Nos testes entra uma
 * versão em memória com os mesmos limites; no app, `secureStore` abaixo.
 */
export type KeyValueStore = {
  getItemAsync(key: string): Promise<string | null>;
  setItemAsync(key: string, value: string): Promise<void>;
  deleteItemAsync(key: string): Promise<void>;
};

/** Chaves aceitas pelo `expo-secure-store`: letras, números, `.`, `-` e `_`. */
export const SECURE_KEY = /^[A-Za-z0-9._-]+$/;
