import { applyEmbeddedCatalog, type LocalDb } from '../../src/data/local/catalog';
import type { LocalContext } from '../../src/data/local/context';
import { profiles } from '../../src/data/local/schema';
import { SyncTransportError } from '../../src/data/sync/transport';
import type { DataRuntime } from '../../src/features/sync/runtime';
import { fakeTimers } from './fake-timers';
import { createLocalDb } from './local-db';
import { applyAll, emptyPage, scriptedTransport } from './scripted-transport';

/**
 * Os dados do aparelho para os testes de tela: um SQLite real em memória por conta (como um
 * arquivo por conta no app), servidor simulado na fronteira e temporizadores controlados.
 */
/** 10/03/2027 12:00 UTC: o relógio dos testes de tela. */
export const SCREEN_START = Date.UTC(2027, 2, 10, 12, 0, 0);

/**
 * O perfil de quem já concluiu o questionário, como se tivesse vindo do servidor: entra direto no
 * banco, sem ir para a fila.
 */
function seedCompletedProfile(db: LocalDb, userId: string) {
  applyEmbeddedCatalog(db);
  const at = new Date(SCREEN_START).toISOString();
  db.insert(profiles)
    .values({
      userId,
      name: 'Ana',
      birthDate: '1990-05-20',
      heightCm: 165,
      sex: null,
      experienceLevel: 'beginner',
      onboardingCompletedAt: at,
      createdAt: at,
      updatedAt: at,
      deletedAt: null,
    })
    .run();
}

/**
 * `onboarded` (padrão `true`): a conta já concluiu o questionário, então o app abre nas abas. Com
 * `false`, o banco começa vazio e o app abre no questionário (decisão 69).
 */
export function fakeDataRuntime({ onboarded = true }: { onboarded?: boolean } = {}) {
  const files = new Map<string, { db: LocalDb; open: boolean }>();
  const deleted: string[] = [];
  const net = { online: true };
  /** Alterações que o servidor simulado aceitou (as tentativas sem rede ficam de fora). */
  const accepted: string[] = [];
  const scripted = scriptedTransport({
    push: (mutations) => {
      if (!net.online) throw new SyncTransportError('network', 'sem conexão');
      accepted.push(...mutations.map((m) => m.mutation_id));
      return applyAll(mutations);
    },
    pull: () => {
      if (!net.online) throw new SyncTransportError('network', 'sem conexão');
      return emptyPage;
    },
  });
  const timers = fakeTimers(SCREEN_START);
  const connectivity = new Set<(online: boolean) => void>();
  const foreground = new Set<(active: boolean) => void>();
  let ids = 0;
  /** Abrir o banco: quantas vezes ainda falha e se está segurado. */
  const opening = { failures: 0, gate: null as Promise<void> | null };
  /** O que foi compartilhado (o último arquivo) e como a opção de compartilhar responde. */
  const sharing = {
    available: true,
    fail: false,
    removed: 0,
    /** Quantas vezes a opção de compartilhar abriu. */
    calls: 0,
    files: [] as { fileName: string; text: string; mimeType: string }[],
  };

  const runtime: DataRuntime = {
    async openDatabase(userId) {
      if (opening.gate) await opening.gate;
      if (opening.failures > 0) {
        opening.failures -= 1;
        throw new Error('não abriu o banco');
      }
      let file = files.get(userId);
      if (!file) {
        file = { db: createLocalDb().db, open: false };
        if (onboarded) seedCompletedProfile(file.db, userId);
        files.set(userId, file);
      }
      file.open = true;
      const opened = file;
      return { db: opened.db, close: () => void (opened.open = false) };
    },
    async deleteDatabase(userId) {
      if (files.get(userId)?.open) throw new Error('apagou o banco ainda aberto');
      files.delete(userId);
      deleted.push(userId);
    },
    transport: scripted.transport,
    newId: () => `00000000-0000-4000-8000-${String(++ids).padStart(12, '0')}`,
    timers,
    // Como o observador do app: avisa o estado atual logo no início e depois só as mudanças.
    watchConnectivity(listener) {
      connectivity.add(listener);
      listener(net.online);
      return () => connectivity.delete(listener);
    },
    watchForeground(listener) {
      foreground.add(listener);
      return () => foreground.delete(listener);
    },
    async shareTextFile(fileName, text, mimeType) {
      if (!sharing.available) return 'unavailable';
      if (sharing.fail) throw new Error('falha ao gravar o arquivo');
      sharing.calls += 1;
      sharing.files = [{ fileName, text, mimeType }];
      return 'shared';
    },
    removeSharedFiles() {
      sharing.files = [];
      sharing.removed += 1;
    },
  };

  /** Grava no banco da conta antes de o app abrir, como se fosse um uso anterior offline. */
  function seed(userId: string, fn: (ctx: LocalContext) => void) {
    let file = files.get(userId);
    if (!file) {
      file = { db: createLocalDb().db, open: false };
      if (onboarded) seedCompletedProfile(file.db, userId);
      files.set(userId, file);
    }
    applyEmbeddedCatalog(file.db);
    fn({
      db: file.db,
      userId,
      now: () => new Date(timers.now()).toISOString(),
      newId: runtime.newId,
    });
  }

  return {
    runtime,
    seed,
    net,
    accepted,
    files,
    deleted,
    timers,
    scripted,
    sharing,
    /** As próximas `times` aberturas do banco falham. */
    failOpen(times = 1) {
      opening.failures = times;
    },
    /** Segura a abertura do banco até chamar a função devolvida. */
    holdOpen() {
      let release!: () => void;
      opening.gate = new Promise<void>((resolve) => {
        release = () => {
          opening.gate = null;
          resolve();
        };
      });
      return release;
    },
    /** Liga ou desliga a internet do servidor simulado e avisa o app. */
    setOnline(online: boolean) {
      net.online = online;
      connectivity.forEach((listener) => listener(online));
    },
    setForeground(active: boolean) {
      foreground.forEach((listener) => listener(active));
    },
  };
}
