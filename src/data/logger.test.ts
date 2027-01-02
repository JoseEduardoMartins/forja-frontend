import { createLogger, sanitizeFields, type LogFields, type LogLevel } from './logger';

const SENSITIVE = {
  email: 'ana.souza@exemplo.test',
  name: 'Ana Souza',
  token:
    'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.dozjgNryP4J3jVmNHl0w5N_XgL0n3I9PlFUP0THsR8U',
  userId: '0f8fad5b-d9cb-469f-a165-70867728950e',
  answer: 'tenho problema cardíaco',
};

describe('registros sem dados pessoais', () => {
  it('SEG-08: só ficam os campos da lista, com forma de identificador ou número', () => {
    expect(
      sanitizeFields({
        code: '23514',
        table: 'profiles',
        kind: 'network',
        count: 3,
        attempt: 2,
        email: SENSITIVE.email,
        screening: { heart: true },
      }),
    ).toEqual({ code: '23514', table: 'profiles', kind: 'network', count: 3, attempt: 2 });
  });

  it.each(Object.entries(SENSITIVE))('SEG-08: %s não passa em nenhum campo', (_name, value) => {
    expect(sanitizeFields({ code: value, table: value, kind: value, count: value })).toEqual({});
  });

  it.each([
    ['negativo', -1],
    ['fracionário', 1.5],
    ['infinito', Number.POSITIVE_INFINITY],
    ['NaN', Number.NaN],
    ['texto', '3'],
  ])('SEG-08: quantidade %s é descartada', (_case, count) => {
    expect(sanitizeFields({ count, attempt: count })).toEqual({});
  });

  it('SEG-08: o registro chega ao destino já limpo, com o nível e o evento', () => {
    const lines: [LogLevel, string, LogFields][] = [];
    const log = createLogger((level, event, fields) => lines.push([level, event, fields]));
    log.warn('sync.item_blocked', {
      table: 'profiles',
      code: SENSITIVE.email,
      ...({ message: SENSITIVE.answer } as object),
    });
    log.error('local_db.open_failed');
    log.error('export.failed', { count: 2 });
    expect(lines).toEqual([
      ['warn', 'sync.item_blocked', { table: 'profiles' }],
      ['error', 'local_db.open_failed', {}],
      ['error', 'export.failed', { count: 2 }],
    ]);
  });

  it('SEG-08: no console, a linha tem o evento e os campos limpos', () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    createLogger().warn('sync.failed', { kind: 'server', code: SENSITIVE.token });
    expect(warn).toHaveBeenCalledWith('[forja] sync.failed {"kind":"server"}');
    warn.mockRestore();
  });
});
