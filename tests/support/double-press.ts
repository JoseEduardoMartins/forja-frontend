import { act } from 'expo-router/testing-library';

type Fiber = { memoizedProps?: Record<string, unknown>; return: Fiber | null } | null;

/**
 * Dois toques que chegam antes de a tela reagir, como num toque duplo rápido no aparelho:
 * `fireEvent.press` espera a tela reagir a cada toque, então o segundo cairia numa tela que já
 * trocou. Acha o `onPress` do botão (como o `fireEvent` faz, subindo pela árvore) e o chama duas
 * vezes no mesmo `act`.
 */
export async function pressTwiceAtOnce(element: { unstable_fiber?: unknown }): Promise<void> {
  let fiber = (element.unstable_fiber ?? null) as Fiber;
  let onPress: (() => void) | null = null;
  while (fiber && !onPress) {
    const handler = fiber.memoizedProps?.onPress;
    if (typeof handler === 'function') onPress = handler as () => void;
    fiber = fiber.return;
  }
  if (!onPress) throw new Error('o elemento não tem onPress');
  const press = onPress;
  await act(async () => {
    press();
    press();
  });
}
