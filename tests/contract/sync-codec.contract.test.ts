import { rowId, SYNC_TABLES, fromServer, toServer } from '../../src/data/sync/tables';

describe('conversão entre o SQLite e o servidor', () => {
  it.each(SYNC_TABLES.map((spec) => [spec.name, spec] as const))(
    'SIN-29: %s ida e volta sem perder nem trocar coluna',
    (name, spec) => {
      const serverRow = Object.fromEntries(spec.columns.map((column, i) => [column, `valor-${i}`]));
      const local = fromServer(name, serverRow);
      expect(Object.keys(local)).toHaveLength(spec.columns.length);
      expect(toServer(name, local, spec.columns)).toEqual(serverRow);
      expect(rowId(name, local)).toBe(rowId(name, serverRow, 'server'));
    },
  );

  it('SIN-29: linha do servidor sem uma coluna do contrato é recusada', () => {
    expect(() => fromServer('training_environments', { id: 'x' })).toThrow('sem a coluna');
  });

  it('SIN-29: tabela fora do contrato é recusada', () => {
    expect(() => toServer('auth_users', {})).toThrow('fora do contrato');
  });

  it('SIN-29: a chave composta vira texto na ordem da chave', () => {
    expect(rowId('environment_equipment', { equipmentId: 'b', environmentId: 'a' })).toBe(
      '["a","b"]',
    );
  });
});
