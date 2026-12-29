import { localDatabaseName } from './database-name';

describe('localDatabaseName', () => {
  it('SIN-13: cada usuário tem o próprio arquivo de banco', () => {
    const a = localDatabaseName('6f1b6c1e-6d2a-4c7e-9a43-3d8f2b7c5e10');
    const b = localDatabaseName('0c8e4b1a-1111-4c7e-9a43-3d8f2b7c5e10');
    expect(a).toBe('forja-6f1b6c1e-6d2a-4c7e-9a43-3d8f2b7c5e10.db');
    expect(a).not.toBe(b);
  });

  it('SIN-13: o mesmo usuário sempre abre o mesmo arquivo, sem depender de maiúsculas', () => {
    expect(localDatabaseName('6F1B6C1E-6D2A-4C7E-9A43-3D8F2B7C5E10')).toBe(
      localDatabaseName('6f1b6c1e-6d2a-4c7e-9a43-3d8f2b7c5e10'),
    );
  });

  it.each(['', 'anon', '../outro', '6f1b6c1e-6d2a-4c7e-9a43-3d8f2b7c5e10/../x'])(
    'SIN-13: id inválido (%p) não abre banco',
    (id) => {
      expect(() => localDatabaseName(id)).toThrow();
    },
  );
});
