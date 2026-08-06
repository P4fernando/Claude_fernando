// HTTP client da Assinafy (secao 5.1 da especificacao).
// Regra de ouro (secao 1.2 / 9): a API key so existe aqui, no backend. Este modulo nunca
// deve ser importado por codigo que roda no browser.

import { AssinafyError, AssinafyNetworkError, AssinafyTimeoutError } from './errors';
import type { AssinafyEnvelope } from './types';

const DEFAULT_TIMEOUT_MS = 15_000;

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(
      `Variavel de ambiente ${name} nao configurada. Preencha .env.local a partir de .env.example (backend apenas).`,
    );
  }
  return value;
}

export type AssinafyRequestInit = Omit<RequestInit, 'headers'> & {
  headers?: Record<string, string>;
  timeoutMs?: number;
  /** Identificador para correlacionar logs desta chamada com a operacao de negocio. */
  correlationId?: string;
};

/**
 * Cliente HTTP fino para a Assinafy API v1. Nao faz retry sozinho — quem chama decide
 * (webhook handler nao deve re-tentar sincronamente; workers de reconciliacao sim).
 */
export async function assinafyRequest<T>(path: string, init: AssinafyRequestInit = {}): Promise<AssinafyEnvelope<T>> {
  const baseUrl = requireEnv('ASSINAFY_BASE_URL');
  const apiKey = requireEnv('ASSINAFY_API_KEY');
  const { timeoutMs = DEFAULT_TIMEOUT_MS, correlationId, ...requestInit } = init;

  const isFormData = typeof FormData !== 'undefined' && requestInit.body instanceof FormData;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);

  let response: Response;
  const startedAt = Date.now();
  try {
    response = await fetch(`${baseUrl}${path}`, {
      ...requestInit,
      headers: {
        'X-Api-Key': apiKey,
        Accept: 'application/json',
        ...(isFormData ? {} : { 'Content-Type': 'application/json' }),
        ...(correlationId ? { 'X-Correlation-Id': correlationId } : {}),
        ...requestInit.headers,
      },
      signal: controller.signal,
    });
  } catch (cause) {
    if (cause instanceof DOMException && cause.name === 'AbortError') {
      throw new AssinafyTimeoutError();
    }
    throw new AssinafyNetworkError(cause);
  } finally {
    clearTimeout(timeout);
  }

  const requestId = response.headers.get('x-request-id');
  const durationMs = Date.now() - startedAt;

  if (!response.ok) {
    const retryAfterHeader = response.headers.get('retry-after');
    const retryAfterSeconds = retryAfterHeader ? Number.parseInt(retryAfterHeader, 10) : null;
    const body = await response.text();
    throw new AssinafyError(response.status, requestId, body, Number.isFinite(retryAfterSeconds) ? retryAfterSeconds : null);
  }

  const json = (await response.json()) as AssinafyEnvelope<T>;
  // Duracao exposta para quem chama registrar em rh_integration_runs (secao 9.2).
  Object.defineProperty(json, '__durationMs', { value: durationMs, enumerable: false });
  return json;
}

export function getAssinafyAccountId(): string {
  return requireEnv('ASSINAFY_ACCOUNT_ID');
}
