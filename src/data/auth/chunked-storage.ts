import { SECURE_KEY, type KeyValueStore } from './key-value-store';

/**
 * Bytes por pedaço. Algumas versões do iOS recusam valores acima de ~2048 bytes no armazenamento
 * seguro, e a sessão do Supabase passa disso; então ela é gravada em pedaços menores (decisão 27).
 */
export const CHUNK_BYTES = 1800;

type Manifest = { generation: number; chunks: number };

function utf8Bytes(codePoint: number): number {
  if (codePoint < 0x80) return 1;
  if (codePoint < 0x800) return 2;
  if (codePoint < 0x10000) return 3;
  return 4;
}

/** Divide o texto em pedaços de até `maxBytes` em UTF-8, sem partir um caractere. */
export function splitUtf8(value: string, maxBytes: number): string[] {
  const chunks: string[] = [];
  let current = '';
  let bytes = 0;
  for (const char of value) {
    const size = utf8Bytes(char.codePointAt(0)!);
    if (bytes + size > maxBytes && current) {
      chunks.push(current);
      current = '';
      bytes = 0;
    }
    current += char;
    bytes += size;
  }
  if (current || chunks.length === 0) chunks.push(current);
  return chunks;
}

/**
 * Armazenamento no formato que o Supabase Auth espera (`getItem`, `setItem`, `removeItem`), gravado
 * em pedaços no armazenamento seguro.
 *
 * A chave guarda só um índice `{ generation, chunks }`; os pedaços ficam em `chave.geração.n`. Uma
 * gravação escreve os pedaços da geração nova, troca o índice e só então apaga a geração antiga:
 * se o app fechar no meio, o índice ainda aponta para um valor inteiro.
 */
export function createChunkedStorage(store: KeyValueStore, chunkBytes = CHUNK_BYTES) {
  const assertKey = (key: string) => {
    if (!SECURE_KEY.test(key)) {
      throw new Error(`chave inválida para o armazenamento seguro: ${key}`);
    }
  };
  const chunkKey = (key: string, generation: number, index: number) =>
    `${key}.${generation}.${index}`;

  async function readManifest(key: string): Promise<Manifest | null> {
    const raw = await store.getItemAsync(key);
    if (raw === null) return null;
    try {
      const parsed = JSON.parse(raw) as Partial<Manifest>;
      if (Number.isInteger(parsed.generation) && Number.isInteger(parsed.chunks)) {
        return { generation: parsed.generation!, chunks: parsed.chunks! };
      }
    } catch {
      // índice ilegível: tratado como ausente
    }
    return null;
  }

  async function deleteChunks(key: string, manifest: Manifest) {
    for (let i = 0; i < manifest.chunks; i += 1) {
      await store.deleteItemAsync(chunkKey(key, manifest.generation, i));
    }
  }

  return {
    async getItem(key: string): Promise<string | null> {
      assertKey(key);
      const manifest = await readManifest(key);
      if (!manifest) return null;
      const parts: string[] = [];
      for (let i = 0; i < manifest.chunks; i += 1) {
        const part = await store.getItemAsync(chunkKey(key, manifest.generation, i));
        if (part === null) return null;
        parts.push(part);
      }
      return parts.join('');
    },

    async setItem(key: string, value: string): Promise<void> {
      assertKey(key);
      const previous = await readManifest(key);
      const generation = previous ? previous.generation + 1 : 0;
      const parts = splitUtf8(value, chunkBytes);
      for (let i = 0; i < parts.length; i += 1) {
        await store.setItemAsync(chunkKey(key, generation, i), parts[i]!);
      }
      await store.setItemAsync(key, JSON.stringify({ generation, chunks: parts.length }));
      if (previous) await deleteChunks(key, previous);
    },

    async removeItem(key: string): Promise<void> {
      assertKey(key);
      const previous = await readManifest(key);
      await store.deleteItemAsync(key);
      if (previous) await deleteChunks(key, previous);
    },
  };
}

export type ChunkedStorage = ReturnType<typeof createChunkedStorage>;
