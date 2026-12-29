import { AppState } from 'react-native';

/** Avisa quando o app entra (true) ou sai (false) do primeiro plano, começando pelo estado atual. */
export function watchForeground(listener: (active: boolean) => void): () => void {
  listener(AppState.currentState === 'active');
  const subscription = AppState.addEventListener('change', (state) => listener(state === 'active'));
  return () => subscription.remove();
}
