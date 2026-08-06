import { describe, expect, it } from 'vitest';
import { buildSignatureIdempotencyKey, buildWebhookEventFallbackId } from '@/src/server/idempotency';

describe('buildSignatureIdempotencyKey (secao 4.2)', () => {
  it('e deterministica para os mesmos parametros', () => {
    const params = { employeeDocumentId: 'doc-1', operation: 'send_for_signature' as const, fileVersion: 'sha-abc' };
    expect(buildSignatureIdempotencyKey(params)).toBe(buildSignatureIdempotencyKey(params));
  });

  it('muda quando a versao do arquivo muda (reenvio de nova versao e permitido)', () => {
    const a = buildSignatureIdempotencyKey({ employeeDocumentId: 'doc-1', operation: 'send_for_signature', fileVersion: 'sha-v1' });
    const b = buildSignatureIdempotencyKey({ employeeDocumentId: 'doc-1', operation: 'send_for_signature', fileVersion: 'sha-v2' });
    expect(a).not.toBe(b);
  });
});

describe('buildWebhookEventFallbackId (secao 6, deduplicar)', () => {
  it('gera o mesmo id de fallback para o mesmo payload+tipo+data', () => {
    const input = { eventType: 'assignment.signed', occurredAt: '2026-08-06T12:00:00Z', payload: { document_id: 'doc-1' } };
    expect(buildWebhookEventFallbackId(input)).toBe(buildWebhookEventFallbackId({ ...input }));
  });

  it('gera ids diferentes para payloads diferentes (evita colapsar eventos distintos)', () => {
    const base = { eventType: 'assignment.signed', occurredAt: '2026-08-06T12:00:00Z' };
    const idA = buildWebhookEventFallbackId({ ...base, payload: { document_id: 'doc-1' } });
    const idB = buildWebhookEventFallbackId({ ...base, payload: { document_id: 'doc-2' } });
    expect(idA).not.toBe(idB);
  });
});
