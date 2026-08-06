// Log estruturado minimo (secao 9.2): correlation_id, entidade interna, endpoint logico
// e duracao — nunca segredo ou conteudo de documento.

type LogFields = Record<string, string | number | boolean | null | undefined>;

const REDACT_KEYS = new Set(['apikey', 'api_key', 'authorization', 'x-api-key', 'password', 'secret']);

function redact(fields: LogFields): LogFields {
  const safe: LogFields = {};
  for (const [key, value] of Object.entries(fields)) {
    safe[key] = REDACT_KEYS.has(key.toLowerCase()) ? '[REDACTED]' : value;
  }
  return safe;
}

function emit(level: 'info' | 'warn' | 'error', message: string, fields: LogFields = {}) {
  const entry = {
    level,
    message,
    timestamp: new Date().toISOString(),
    ...redact(fields),
  };
  // eslint-disable-next-line no-console
  console[level === 'info' ? 'log' : level](JSON.stringify(entry));
}

export const logger = {
  info: (message: string, fields?: LogFields) => emit('info', message, fields),
  warn: (message: string, fields?: LogFields) => emit('warn', message, fields),
  error: (message: string, fields?: LogFields) => emit('error', message, fields),
};

export function newCorrelationId(): string {
  return crypto.randomUUID();
}
