// Regras de idempotencia (secao 4.2): chave = employee_document_id + operacao + versao
// do arquivo. Usada para nunca criar dois processos de assinatura ativos para o mesmo
// documento interno, e para o dedup de eventos de webhook.

import { createHash } from 'node:crypto';

export function buildSignatureIdempotencyKey(params: {
  employeeDocumentId: string;
  operation: 'send_for_signature';
  fileVersion: string; // ex.: sha256 do PDF de origem ou timestamp de upload
}): string {
  return `${params.employeeDocumentId}:${params.operation}:${params.fileVersion}`;
}

/**
 * Fallback de deduplicacao de webhook quando o provedor nao envia um ID de entrega/evento
 * estavel (secao 6, etapa "Deduplicar"): hash de payload + tipo + data.
 */
export function buildWebhookEventFallbackId(params: {
  eventType: string;
  occurredAt: string | undefined;
  payload: unknown;
}): string {
  const hash = createHash('sha256');
  hash.update(params.eventType);
  hash.update(params.occurredAt ?? '');
  hash.update(JSON.stringify(params.payload));
  return `fallback:${hash.digest('hex')}`;
}
