// find/create/update de signatarios (T04 / secao 4.2: procurar vinculo interno antes de
// criar; se necessario, buscar por e-mail para evitar duplicidade).

import { assinafyRequest } from './client';
import type { AssinafySigner } from './types';

export type CreateSignerInput = {
  full_name: string;
  email: string;
  phone?: string;
};

/** POST /v1/accounts/{id}/signers */
export async function createSigner(accountId: string, input: CreateSignerInput, correlationId?: string) {
  return assinafyRequest<AssinafySigner>(`/v1/accounts/${accountId}/signers`, {
    method: 'POST',
    body: JSON.stringify(input),
    correlationId,
  });
}

/** GET /v1/accounts/{id}/signers?email=... — usado para deduplicar antes de criar. */
export async function findSignerByEmail(accountId: string, email: string, correlationId?: string) {
  const search = new URLSearchParams({ email });
  return assinafyRequest<AssinafySigner[]>(`/v1/accounts/${accountId}/signers?${search.toString()}`, {
    correlationId,
  });
}

/**
 * Garante um signatario sem duplicidade (AC03): primeiro tenta localizar por e-mail;
 * so cria se nao existir. O chamador ainda deve checar rh_provider_signers localmente
 * antes de bater na API (idempotencia em duas camadas, secao 4.2).
 */
export async function ensureSigner(accountId: string, input: CreateSignerInput, correlationId?: string) {
  const existing = await findSignerByEmail(accountId, input.email, correlationId);
  if (existing.data.length > 0) {
    return existing.data[0]!;
  }
  const created = await createSigner(accountId, input, correlationId);
  return created.data;
}
