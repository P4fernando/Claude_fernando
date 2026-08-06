// Erros normalizados da integracao Assinafy (secao 9.1 da especificacao).
// O tratamento de retry/backoff fica a cargo de quem chama (client.ts para timeout/5xx,
// workers/reconcile-signatures.ts para o loop de reconciliacao).

export type AssinafyErrorKind =
  | 'auth' // 401/403 - bloquear novas operacoes, alerta critico
  | 'validation' // 400/422 - nao repetir automaticamente
  | 'not_found' // 404 - marcar divergencia e reconciliar vinculo/ID
  | 'rate_limited' // 429 - respeitar Retry-After
  | 'server' // 5xx - retry seguro e idempotente
  | 'timeout'
  | 'network'
  | 'unknown';

function classify(status: number): AssinafyErrorKind {
  if (status === 0) return 'timeout';
  if (status === 401 || status === 403) return 'auth';
  if (status === 400 || status === 422) return 'validation';
  if (status === 404) return 'not_found';
  if (status === 429) return 'rate_limited';
  if (status >= 500) return 'server';
  return 'unknown';
}

export class AssinafyError extends Error {
  readonly status: number;
  readonly kind: AssinafyErrorKind;
  readonly requestId: string | null;
  readonly retryAfterSeconds: number | null;
  readonly body: string;

  constructor(
    status: number,
    requestId: string | null,
    body: string,
    retryAfterSeconds: number | null = null,
  ) {
    super(`Assinafy API respondeu ${status}${requestId ? ` (request-id=${requestId})` : ''}`);
    this.name = 'AssinafyError';
    this.status = status;
    this.kind = classify(status);
    this.requestId = requestId;
    this.retryAfterSeconds = retryAfterSeconds;
    this.body = body;
  }

  /** Retry seguro apenas para timeout/rede/5xx/429 (secao 9.1). Nunca para 400/401/403/404. */
  get isRetryable(): boolean {
    return this.kind === 'server' || this.kind === 'timeout' || this.kind === 'network' || this.kind === 'rate_limited';
  }
}

export class AssinafyTimeoutError extends AssinafyError {
  constructor(requestId: string | null = null) {
    super(0, requestId, 'timeout');
    this.name = 'AssinafyTimeoutError';
  }
}

export class AssinafyNetworkError extends AssinafyError {
  constructor(cause: unknown) {
    super(0, null, cause instanceof Error ? cause.message : String(cause));
    this.name = 'AssinafyNetworkError';
  }
}
