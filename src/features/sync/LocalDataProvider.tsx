import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

import { applyEmbeddedCatalog } from '@/data/local/catalog';
import type { LocalContext } from '@/data/local/context';
import { createBodyMeasurementsRepository } from '@/data/repositories/body-measurements';
import { logger } from '@/data/logger';
import { createCatalogRepository } from '@/data/repositories/catalog';
import { createEnvironmentsRepository } from '@/data/repositories/environments';
import { createCustomExercisesRepository } from '@/data/repositories/custom-exercises';
import { createExercisePreferencesRepository } from '@/data/repositories/exercise-preferences';
import {
  buildGenerationInput,
  environmentOf,
  type GenerationInputResult,
} from '@/data/repositories/generation-input';
import { createHealthScreeningsRepository } from '@/data/repositories/health-screenings';
import { createLimitationsRepository } from '@/data/repositories/limitations';
import { completeOnboarding } from '@/data/repositories/onboarding';
import { createOnboardingDraftStore } from '@/data/repositories/onboarding-draft';
import { createExportRepository } from '@/data/repositories/export';
import { createProfileEditor } from '@/data/repositories/profile-edit';
import { createPlansRepository } from '@/data/repositories/plans';
import { createSessionEnd } from '@/data/repositories/session-end';
import { createSessionsRepository } from '@/data/repositories/sessions';
import { createHistoryRepository } from '@/data/repositories/history';
import { createSuggestionsRepository } from '@/data/repositories/suggestions';
import { createPreferencesRepository, createProfileRepository } from '@/data/repositories/profile';
import {
  createSyncEngine,
  type SyncEngine,
  type SyncResult,
  type SyncState,
} from '@/data/sync/engine';
import { retryBlocked } from '@/data/sync/outbox';
import type { DayEnvironment } from '@/domain/generator/types';
import type { OnboardingAnswers } from '@/domain/onboarding/steps';
import { localDate } from '@/domain/time/dates';
import { createSyncScheduler, type SyncScheduler } from '@/data/sync/scheduler';
import { useAuth } from '@/features/auth/AuthProvider';
import { ErrorState, LoadingState } from '@/ui';

import type { DataRuntime, OpenedDatabase } from './runtime';

type Session = {
  userId: string;
  /** Fecha o banco uma vez só (sair e desmontar chamam os dois). */
  close(): void;
  ctx: LocalContext;
  engine: SyncEngine;
  scheduler: SyncScheduler;
};

export type LocalData = {
  userId: string;
  repositories: {
    profile: ReturnType<typeof createProfileRepository>;
    preferences: ReturnType<typeof createPreferencesRepository>;
    measurements: ReturnType<typeof createBodyMeasurementsRepository>;
    /** Editar dados, peso e preferências pelo Perfil (decisão 152). */
    profileEditor: ReturnType<typeof createProfileEditor>;
    environments: ReturnType<typeof createEnvironmentsRepository>;
    healthScreenings: ReturnType<typeof createHealthScreeningsRepository>;
    limitations: ReturnType<typeof createLimitationsRepository>;
    catalog: ReturnType<typeof createCatalogRepository>;
    plans: ReturnType<typeof createPlansRepository>;
    exercisePreferences: ReturnType<typeof createExercisePreferencesRepository>;
    customExercises: ReturnType<typeof createCustomExercisesRepository>;
    /** Sessões de treino: cada série gravada na hora (Fase 7). */
    sessions: ReturnType<typeof createSessionsRepository>;
    /** Concluir a sessão e levar ao treino o que a pessoa confirmar (decisão 118). */
    sessionEnd: ReturnType<typeof createSessionEnd>;
    /** Sugestões de progressão: aceitar, ajustar e ignorar (Fase 8). */
    suggestions: ReturnType<typeof createSuggestionsRepository>;
    /** Histórico em páginas, calendário, detalhe e gráfico (Fase 8). */
    history: ReturnType<typeof createHistoryRepository>;
    /**
     * A entrada do gerador com o que está no aparelho, no dia de hoje, e uma semente nova a cada
     * geração ("Gerar outro", GER-27).
     */
    generation: {
      input(): GenerationInputResult;
      newSeed(): string;
      /** O ambiente de um dia no formato do domínio; dia sem ambiente usa o padrão (decisão 96). */
      environment(environmentId: string | null): DayEnvironment | null;
    };
    /** Só neste aparelho, sem sincronizar (decisão 66). */
    onboardingDraft: ReturnType<typeof createOnboardingDraftStore>;
    /** Conclui o questionário numa transação só (decisão 66). */
    onboarding: { complete(answers: OnboardingAnswers): void };
  };
  /** Agora, em ISO 8601 (UTC), pelo relógio do runtime. */
  now(): string;
  /** Temporizadores do runtime ("Desfazer" por 10 s, decisão 87). */
  timers: Pick<DataRuntime['timers'], 'setTimeout' | 'clearTimeout'>;
  /** A data local de hoje ('AAAA-MM-DD'), no fuso do app, pelo relógio do runtime. */
  today(): string;
  sync: SyncState;
  /**
   * O questionário inicial foi concluído (aqui ou em outro aparelho, depois de sincronizar)? Sem
   * isso, só o questionário abre (decisão 69).
   */
  onboarded: boolean;
  /** "Sincronizar agora". */
  syncNow(): Promise<SyncResult>;
  /** Itens bloqueados voltam a esperar envio e a sincronização roda. */
  retryBlocked(): Promise<SyncResult>;
  /** Apaga o banco deste aparelho e sai da conta (decisão 21). Quem chama já pediu confirmação. */
  signOut(): Promise<void>;
  /** Há conexão agora (o aviso de sem internet e as ações que precisam dela, decisão 153). */
  online: boolean;
  /**
   * Exclui a conta no servidor e, se deu certo, apaga o banco deste aparelho e sai (decisão 151).
   * Quem chama já pediu a confirmação.
   */
  deleteAccount(): Promise<{ ok: true } | { ok: false; failure: 'offline' | 'unknown' }>;
  /**
   * Monta o arquivo com os dados do usuário e abre a opção de compartilhar (decisão 150). Funciona
   * sem internet, com o que está no aparelho.
   */
  exportData(): Promise<'shared' | 'unavailable' | 'failed'>;
};

type ContextValue =
  { status: 'loading' } | { status: 'error'; retry(): void } | { status: 'ready'; data: LocalData };

const LocalDataContext = createContext<ContextValue>({ status: 'loading' });

function closeOnce(opened: OpenedDatabase) {
  let closed = false;
  return () => {
    if (closed) return;
    closed = true;
    opened.close();
  };
}

/**
 * Abre o banco da conta deste aparelho (um arquivo por usuário), com o catálogo embutido, e liga o
 * sincronizador aos gatilhos: abrir, primeiro plano, conexão e gravações locais (SIN-20).
 */
export function LocalDataProvider({
  runtime,
  children,
}: {
  runtime: DataRuntime;
  children: ReactNode;
}) {
  const { state, service } = useAuth();
  const userId = state && state.status !== 'signed_out' ? state.userId : null;
  const [session, setSession] = useState<Session | null>(null);
  const [sync, setSync] = useState<SyncState | null>(null);
  const [failed, setFailed] = useState(false);
  // Cada "Tentar de novo" abre o banco outra vez.
  const [attempt, setAttempt] = useState(0);
  const [online, setOnline] = useState(true);

  useEffect(() => {
    if (!userId) return;
    let current: Session | null = null;
    let cancelled = false;
    void runtime.openDatabase(userId).then(
      (opened) => {
        if (cancelled) return opened.close();
        applyEmbeddedCatalog(opened.db);
        const clock = runtime.timers.now;
        const engine = createSyncEngine({ db: opened.db, transport: runtime.transport, clock });
        const scheduler = createSyncScheduler(engine, runtime.timers);
        const ctx: LocalContext = {
          db: opened.db,
          userId,
          now: () => new Date(clock()).toISOString(),
          newId: runtime.newId,
          onWrite: () => scheduler.onLocalChange(),
        };
        current = { userId, close: closeOnce(opened), ctx, engine, scheduler };
        engine.subscribe(setSync);
        setSync(engine.getState());
        setSession(current);
        void scheduler.onOpen();
      },
      () => {
        logger.error('local_db.open_failed');
        if (!cancelled) setFailed(true);
      },
    );
    return () => {
      cancelled = true;
      if (current) {
        current.scheduler.dispose();
        current.close();
      }
      setSession(null);
      setSync(null);
      setFailed(false);
    };
  }, [runtime, userId, attempt]);

  useEffect(() => {
    if (!session) return;
    const stopForeground = runtime.watchForeground(
      (active) => void session.scheduler.onForeground(active),
    );
    const stopConnectivity = runtime.watchConnectivity((isOnline) => {
      setOnline(isOnline);
      void session.scheduler.onConnectivity(isOnline);
    });
    return () => {
      stopForeground();
      stopConnectivity();
    };
  }, [runtime, session]);

  // Entrou de novo depois de a sessão terminar: o que ficou guardado vai para o servidor.
  const status = state?.status;
  useEffect(() => {
    if (session && status === 'active') void session.scheduler.onOpen();
  }, [session, status]);

  const repositories = useMemo(
    () =>
      session && {
        profile: createProfileRepository(session.ctx),
        preferences: createPreferencesRepository(session.ctx),
        measurements: createBodyMeasurementsRepository(session.ctx),
        profileEditor: createProfileEditor(session.ctx),
        environments: createEnvironmentsRepository(session.ctx),
        healthScreenings: createHealthScreeningsRepository(session.ctx),
        limitations: createLimitationsRepository(session.ctx),
        catalog: createCatalogRepository(session.ctx.db),
        plans: createPlansRepository(session.ctx),
        exercisePreferences: createExercisePreferencesRepository(session.ctx),
        customExercises: createCustomExercisesRepository(session.ctx),
        sessions: createSessionsRepository(session.ctx),
        sessionEnd: createSessionEnd(session.ctx),
        suggestions: createSuggestionsRepository(session.ctx),
        history: createHistoryRepository(session.ctx),
        generation: {
          input: () => buildGenerationInput(session.ctx, localDate(session.ctx.now())),
          newSeed: () => session.ctx.newId(),
          environment: (environmentId: string | null) => {
            const environments = createEnvironmentsRepository(session.ctx);
            const env =
              (environmentId ? environments.get(environmentId) : null) ?? environments.getDefault();
            return env ? environmentOf(session.ctx, env) : null;
          },
        },
        onboardingDraft: createOnboardingDraftStore(session.ctx.db),
        onboarding: {
          complete: (answers: OnboardingAnswers) => void completeOnboarding(session.ctx, answers),
        },
      },
    [session],
  );

  // O estado da sincronização é um objeto novo a cada gravação local (a contagem de pendências) e a
  // cada recebimento, então serve de sinal para reler o perfil.
  const onboarded = useMemo(
    () => (repositories ? repositories.profile.get()?.onboardingCompletedAt != null : false),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `sync` só dispara a releitura
    [repositories, sync],
  );

  let value: ContextValue;
  if (failed) value = { status: 'error', retry: () => setAttempt((n) => n + 1) };
  else if (!session || !sync || !repositories) value = { status: 'loading' };
  else {
    const { ctx, engine, scheduler } = session;
    value = {
      status: 'ready',
      data: {
        userId: session.userId,
        repositories,
        sync,
        onboarded,
        now: () => ctx.now(),
        today: () => localDate(ctx.now()),
        timers: runtime.timers,
        syncNow: () => scheduler.manual(),
        retryBlocked: () => {
          retryBlocked(ctx.db);
          engine.notifyLocalChange();
          return scheduler.manual();
        },
        async signOut() {
          scheduler.dispose();
          session.close();
          runtime.removeSharedFiles();
          await runtime.deleteDatabase(session.userId);
          await service.signOut();
        },
        online,
        async exportData() {
          try {
            const document = createExportRepository(ctx).build();
            const day = localDate(document.exportedAt);
            return await runtime.shareTextFile(
              `forja-dados-${day}.json`,
              JSON.stringify(document, null, 2),
              'application/json',
            );
          } catch {
            logger.error('export.failed');
            return 'failed';
          }
        },
        async deleteAccount() {
          const result = await service.deleteAccount();
          if (!result.ok) {
            logger.error('account.delete_failed', { kind: result.failure });
            return result;
          }
          scheduler.dispose();
          session.close();
          runtime.removeSharedFiles();
          await runtime.deleteDatabase(session.userId);
          await service.signOut();
          return result;
        },
      },
    };
  }
  return <LocalDataContext.Provider value={value}>{children}</LocalDataContext.Provider>;
}

/** Os dados do aparelho. Só existe dentro de <LocalDataGate>. */
export function useLocalData(): LocalData {
  const value = useContext(LocalDataContext);
  if (value.status !== 'ready')
    throw new Error('useLocalData precisa estar dentro de <LocalDataGate>.');
  return value.data;
}

/**
 * Para as rotas decidirem entre o questionário e as abas sem exigir o banco aberto: `loading`
 * enquanto abre, `error` se não abriu (as abas mostram a mensagem) e, pronto, se já concluiu.
 */
export function useOnboardingGate(): 'loading' | 'error' | 'pending' | 'done' {
  const value = useContext(LocalDataContext);
  if (value.status !== 'ready') return value.status;
  return value.data.onboarded ? 'done' : 'pending';
}

/** Espera o banco da conta abrir antes de mostrar as telas que usam os dados. */
export function LocalDataGate({ children }: { children: ReactNode }) {
  const value = useContext(LocalDataContext);
  if (value.status === 'error') {
    return (
      <ErrorState
        description="Não foi possível abrir os dados deste aparelho."
        onRetry={value.retry}
      />
    );
  }
  if (value.status === 'loading') return <LoadingState />;
  return <>{children}</>;
}
