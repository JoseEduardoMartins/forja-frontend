import * as Haptics from 'expo-haptics';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

/**
 * O que a execução usa do aparelho (decisão 114): vibrar e avisar o fim do descanso com o app em
 * segundo plano. Nos testes entra uma versão falsa.
 */
export type SessionDevice = {
  /** Pede a permissão do aviso só se ainda não foi respondida; devolve se pode avisar. */
  allowNotifications(): Promise<boolean>;
  /** Agenda o aviso do fim do descanso e devolve o id para cancelar. */
  scheduleRestEnd(seconds: number): Promise<string>;
  cancelRestEnd(id: string): Promise<void>;
  vibrate(): void;
};

const CHANNEL = 'rest';
/** Texto genérico, sem nome de exercício nem dado de saúde (dados sensíveis pela LGPD). */
export const REST_END_TEXT = 'Descanso encerrado';

let device: SessionDevice | undefined;

export function getSessionDevice(): SessionDevice {
  if (!device) {
    let channel: Promise<unknown> | null = null;
    // No Android o canal precisa existir antes do pedido de permissão.
    const ensureChannel = () =>
      Platform.OS === 'android'
        ? (channel ??= Notifications.setNotificationChannelAsync(CHANNEL, {
            name: 'Descanso',
            // O tipo confirma; o plugin de import não segue o `export *` do pacote até o enum.
            // eslint-disable-next-line import/namespace
            importance: Notifications.AndroidImportance.HIGH,
          }))
        : Promise.resolve();
    device = {
      async allowNotifications() {
        await ensureChannel();
        const current = await Notifications.getPermissionsAsync();
        if (current.granted) return true;
        if (current.status !== 'undetermined') return false;
        return (await Notifications.requestPermissionsAsync()).granted;
      },
      async scheduleRestEnd(seconds) {
        await ensureChannel();
        return Notifications.scheduleNotificationAsync({
          content: { title: REST_END_TEXT },
          trigger: {
            type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
            seconds: Math.max(1, Math.round(seconds)),
            channelId: CHANNEL,
          },
        });
      },
      cancelRestEnd: (id) => Notifications.cancelScheduledNotificationAsync(id),
      vibrate: () => {
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      },
    };
  }
  return device;
}
