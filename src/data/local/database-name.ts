const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/**
 * Nome do arquivo SQLite da conta: um banco por usuário, para nunca misturar contas no mesmo
 * aparelho (continuação, seção 2.2).
 */
export function localDatabaseName(userId: string): string {
  const id = userId.toLowerCase();
  if (!UUID.test(id)) {
    throw new Error('id de usuário inválido para o banco local');
  }
  return `forja-${id}.db`;
}
