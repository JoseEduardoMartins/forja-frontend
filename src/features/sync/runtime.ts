import { randomUUID } from 'expo-crypto';
import { deleteDatabaseAsync } from 'expo-sqlite';

import { watchConnectivity } from '@/data/device/connectivity';
import { watchForeground } from '@/data/device/foreground';
import { removeSharedFiles, shareTextFile } from '@/data/device/share-file';
import type { LocalDb } from '@/data/local/catalog';
import { openLocalDatabase } from '@/data/local/database';
import { localDatabaseName } from '@/data/local/database-name';
import type { Timers } from '@/data/sync/scheduler';
import { createSupabaseTransport, type SyncTransport } from '@/data/sync/transport';
import { getSupabase } from '@/features/auth/runtime';

export type OpenedDatabase = { db: LocalDb; close(): void };

/** O que os dados do aparelho precisam. Nos testes entra um SQLite em memória e um servidor falso. */
export type DataRuntime = {
  openDatabase(userId: string): Promise<OpenedDatabase>;
  /** Apaga o arquivo do banco do usuário (já fechado). */
  deleteDatabase(userId: string): Promise<void>;
  transport: SyncTransport;
  newId(): string;
  timers: Timers;
  watchForeground(listener: (active: boolean) => void): () => void;
  watchConnectivity(listener: (online: boolean) => void): () => void;
  /** Abre a opção de compartilhar do sistema com um arquivo de texto (exportar, decisão 150). */
  shareTextFile(
    fileName: string,
    text: string,
    mimeType: string,
  ): Promise<'shared' | 'unavailable'>;
  /** Apaga os arquivos exportados do cache. */
  removeSharedFiles(): void;
};

let runtime: DataRuntime | undefined;

export function getDataRuntime(): DataRuntime {
  if (!runtime) {
    runtime = {
      async openDatabase(userId) {
        const db = await openLocalDatabase(userId);
        return { db, close: () => db.$client.closeSync() };
      },
      deleteDatabase: (userId) => deleteDatabaseAsync(localDatabaseName(userId)),
      transport: createSupabaseTransport(getSupabase().client),
      newId: randomUUID,
      timers: {
        setTimeout: (fn, ms) => setTimeout(fn, ms),
        clearTimeout: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
        now: () => Date.now(),
      },
      watchForeground,
      watchConnectivity,
      shareTextFile,
      removeSharedFiles,
    };
  }
  return runtime;
}
