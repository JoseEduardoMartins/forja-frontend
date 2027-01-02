/**
 * Registros do app (SEG-08, decisão 154). Só aceita os eventos e os campos desta lista: código de
 * erro, tabela, tipo, quantidade e tentativa. Texto só como identificador curto (letras, números,
 * `_`, `.` e `-`, até 32 caracteres), então e-mail, nome, frase, token e id de usuário nunca passam.
 * Nada é enviado para fora do aparelho.
 */

export type LogEvent =
  | 'sync.failed'
  | 'sync.item_blocked'
  | 'local_db.open_failed'
  | 'account.delete_failed'
  | 'export.failed';

export type LogLevel = 'warn' | 'error';

/** Os únicos campos que um registro pode ter. */
export type LogFields = {
  code?: string;
  table?: string;
  kind?: string;
  count?: number;
  attempt?: number;
};

export type LogSink = (level: LogLevel, event: LogEvent, fields: LogFields) => void;

const ALLOWED: readonly (keyof LogFields)[] = ['code', 'table', 'kind', 'count', 'attempt'];
const SAFE_TEXT = /^[A-Za-z0-9_.-]{1,32}$/;

/** Fica só o que está na lista e tem forma de identificador ou número. */
export function sanitizeFields(fields: Record<string, unknown>): LogFields {
  const clean: Record<string, string | number> = {};
  for (const key of ALLOWED) {
    const value = fields[key];
    if (key === 'count' || key === 'attempt') {
      if (typeof value === 'number' && Number.isInteger(value) && value >= 0) clean[key] = value;
    } else if (typeof value === 'string' && SAFE_TEXT.test(value)) {
      clean[key] = value;
    }
  }
  return clean as LogFields;
}

const consoleSink: LogSink = (level, event, fields) => {
  const line = `[forja] ${event} ${JSON.stringify(fields)}`;
  // O único lugar do app que escreve no console (conferido em tests/contract).
  if (level === 'error') console.error(line);
  else console.warn(line);
};

export function createLogger(sink: LogSink = consoleSink) {
  const log =
    (level: LogLevel) =>
    (event: LogEvent, fields: LogFields = {}) =>
      sink(level, event, sanitizeFields(fields as Record<string, unknown>));
  return { warn: log('warn'), error: log('error') };
}

export type Logger = ReturnType<typeof createLogger>;

/** O registro do app; os testes trocam o destino com `createLogger`. */
export const logger = createLogger();
