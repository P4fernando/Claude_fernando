// Catalogo de eventos e assinatura de webhook (secao 6.1).
// PONTO A VALIDAR NO TESTE: nao fixar codigos de evento no codigo-fonte antes de
// consultar GET /v1/webhooks/event-types no ambiente real da conta. As constantes abaixo
// sao um palpite razoavel a partir da referencia publica e devem ser substituidas pelo
// catalogo efetivo assim que o T07 for executado no sandbox.

import { assinafyRequest } from './client';
import type { AssinafyWebhookEventType } from './types';

/** GET /v1/webhooks/event-types — fonte da verdade para os codigos de evento. */
export async function listWebhookEventTypes(correlationId?: string) {
  return assinafyRequest<AssinafyWebhookEventType[]>('/v1/webhooks/event-types', { correlationId });
}

export type WebhookSubscriptionInput = {
  url: string;
  events: string[];
};

/** GET/PUT .../webhooks/subscriptions — configura destino e eventos assinados. */
export async function getWebhookSubscription(correlationId?: string) {
  return assinafyRequest<WebhookSubscriptionInput | null>('/v1/webhooks/subscriptions', { correlationId });
}

export async function putWebhookSubscription(input: WebhookSubscriptionInput, correlationId?: string) {
  return assinafyRequest<WebhookSubscriptionInput>('/v1/webhooks/subscriptions', {
    method: 'PUT',
    body: JSON.stringify(input),
    correlationId,
  });
}

/**
 * Placeholder ate a Assinafy confirmar o mecanismo oficial de assinatura do webhook
 * (secao 6.1, "PONTO A VALIDAR NO TESTE"). Por ora, restringimos por segredo compartilhado
 * enviado em header customizado configurado no lado da Assinafy/gateway, e SEMPRE
 * reconciliamos via API antes de aplicar transicao de estado — nunca confiamos so no
 * webhook (secao 6, "webhook + reconciliacao").
 */
export function verifyWebhookSharedSecret(receivedSecret: string | null): boolean {
  const expected = process.env.ASSINAFY_WEBHOOK_SECRET;
  if (!expected) {
    throw new Error('ASSINAFY_WEBHOOK_SECRET nao configurado.');
  }
  if (!receivedSecret) return false;
  return timingSafeEqual(receivedSecret, expected);
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let mismatch = 0;
  for (let i = 0; i < a.length; i += 1) {
    mismatch |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return mismatch === 0;
}

export const KNOWN_EVENT_GROUPS = {
  preparation: ['document.metadata_processing', 'document.metadata_ready'],
  sending: ['assignment.created', 'assignment.pending_signature'],
  viewing: ['assignment.viewed'],
  signing: ['assignment.signed'],
  certification: ['document.certificating', 'document.certificated'],
  rejection: ['assignment.rejected_by_signer', 'assignment.rejected_by_user'],
  expiration: ['assignment.expired'],
  failure: ['document.failed'],
} as const;
