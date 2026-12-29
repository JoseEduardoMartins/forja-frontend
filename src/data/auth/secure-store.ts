import * as SecureStore from 'expo-secure-store';

import type { KeyValueStore } from './key-value-store';

// Tokens não vão para backup nem migram para outro aparelho, e ficam legíveis depois do primeiro
// desbloqueio (o app pode renovar a sessão ao voltar do segundo plano).
const options: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
};

/** Armazenamento seguro do sistema (Keychain no iOS, Keystore no Android). */
export const secureStore: KeyValueStore = {
  getItemAsync: (key) => SecureStore.getItemAsync(key, options),
  setItemAsync: (key, value) => SecureStore.setItemAsync(key, value, options),
  deleteItemAsync: (key) => SecureStore.deleteItemAsync(key, options),
};
