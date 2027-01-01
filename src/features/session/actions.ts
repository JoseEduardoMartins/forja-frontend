import { SessionError } from '@/data/repositories/sessions';
import type { DayChange } from '@/domain/workout/environment-change';
import type { LocalData } from '@/features/sync/LocalDataProvider';

type Repositories = LocalData['repositories'];

export type StartResult = { ok: true; sessionId: string } | { ok: false; message: string };

/**
 * Começa o treino do dia e devolve a sessão. Já havendo uma em andamento (de outro aparelho, ou um
 * segundo toque no botão), não começa outra e avisa (EXE-05).
 */
export function startSession(
  repositories: Repositories,
  input: { workoutId: string; environmentId?: string | null; changes?: readonly DayChange[] },
): StartResult {
  try {
    return { ok: true, sessionId: repositories.sessions.start(input).id };
  } catch (error) {
    if (error instanceof SessionError && error.code === 'in_progress') {
      return {
        ok: false,
        message: 'Já há um treino em andamento. Continue ou conclua esse em Hoje.',
      };
    }
    if (error instanceof SessionError && error.code === 'invalid') {
      return { ok: false, message: 'O treino mudou. Confira de novo antes de começar.' };
    }
    return { ok: false, message: 'Não foi possível começar o treino. Tente de novo.' };
  }
}
