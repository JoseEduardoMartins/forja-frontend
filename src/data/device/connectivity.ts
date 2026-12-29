import { addNetworkStateListener, getNetworkStateAsync, type NetworkState } from 'expo-network';

const isOnline = (state: NetworkState) =>
  Boolean(state.isConnected) && state.isInternetReachable !== false;

/**
 * Avisa quando a internet muda (true = conectado). Chama o ouvinte logo no início com o estado
 * atual e depois só nas mudanças.
 */
export function watchConnectivity(listener: (online: boolean) => void): () => void {
  let last: boolean | null = null;
  const emit = (online: boolean) => {
    if (online !== last) {
      last = online;
      listener(online);
    }
  };
  const subscription = addNetworkStateListener((state) => emit(isOnline(state)));
  void getNetworkStateAsync().then((state) => emit(isOnline(state)));
  return () => subscription.remove();
}
