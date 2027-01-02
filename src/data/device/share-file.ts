import { Directory, File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

/** Pasta só dos arquivos exportados, no cache do app. */
const exportsDir = () => new Directory(Paths.cache, 'exportacoes');

/**
 * Grava o texto num arquivo do cache e abre a opção de compartilhar do sistema (decisão 150). Cada
 * exportação substitui a anterior. `unavailable` quando o aparelho não compartilha arquivos.
 */
export async function shareTextFile(
  fileName: string,
  text: string,
  mimeType: string,
): Promise<'shared' | 'unavailable'> {
  if (!(await Sharing.isAvailableAsync())) return 'unavailable';
  removeSharedFiles();
  const dir = exportsDir();
  dir.create({ intermediates: true, idempotent: true });
  const file = new File(dir, fileName);
  file.create({ overwrite: true });
  await file.write(text);
  await Sharing.shareAsync(file.uri, { mimeType, dialogTitle: 'Exportar meus dados' });
  return 'shared';
}

/** Apaga os arquivos exportados: ao sair e ao excluir a conta, nada dos dados fica no cache. */
export function removeSharedFiles(): void {
  const dir = exportsDir();
  if (dir.exists) dir.delete();
}
