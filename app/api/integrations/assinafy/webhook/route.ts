// Endpoint publico do webhook Assinafy (secao 6). Fluxo: receber rapido -> validar ->
// deduplicar -> persistir cru -> processar (reconciliando via GET, nunca confiando cegamente
// no payload) -> responder 2xx. A logica de "aplicar transicao + arquivar certificado" e
// compartilhada com o resync manual e o worker de reconciliacao via src/server/reconcile.ts.

import { createHash } from 'node:crypto';
import { NextResponse } from 'next/server';
import { verifyWebhookSharedSecret } from '@/src/integrations/assinafy/webhooks';
import { buildWebhookEventFallbackId } from '@/src/server/idempotency';
import { reconcileProcessById } from '@/src/server/reconcile';
import { getServiceSupabase } from '@/src/server/supabase';
import { logger, newCorrelationId } from '@/src/server/logger';

export const dynamic = 'force-dynamic';

type WebhookPayload = {
  id?: string;
  event?: string;
  document_id?: string;
  assignment_id?: string;
  occurred_at?: string;
  decline_reason?: string;
  [key: string]: unknown;
};

export async function POST(request: Request) {
  const correlationId = newCorrelationId();

  // Receber: corpo bruto preservado antes de qualquer parse (permite validar assinatura
  // futura sem reserializar, e evita perder bytes originais na trilha de auditoria).
  const rawBody = await request.text();

  // Validar: mecanismo provisorio por segredo compartilhado ate a Assinafy confirmar o
  // esquema oficial (secao 6.1, PONTO A VALIDAR NO TESTE). A fonte de verdade do estado
  // continua sendo o GET /v1/documents/{id} dentro de reconcileProcessById.
  const receivedSecret = request.headers.get('x-webhook-secret');
  let secretOk: boolean;
  try {
    secretOk = verifyWebhookSharedSecret(receivedSecret);
  } catch {
    logger.error('ASSINAFY_WEBHOOK_SECRET ausente na configuracao', { correlation_id: correlationId });
    return NextResponse.json({ ok: false, message: 'Webhook nao configurado no backend.' }, { status: 500 });
  }
  if (!secretOk) {
    logger.warn('Webhook Assinafy rejeitado: segredo invalido', { correlation_id: correlationId });
    return NextResponse.json({ ok: false }, { status: 401 });
  }

  let payload: WebhookPayload;
  try {
    payload = JSON.parse(rawBody) as WebhookPayload;
  } catch {
    logger.warn('Webhook Assinafy com corpo invalido', { correlation_id: correlationId });
    return NextResponse.json({ ok: false, message: 'JSON invalido' }, { status: 400 });
  }

  const eventType = payload.event ?? 'unknown';
  const providerEventId =
    payload.id ?? buildWebhookEventFallbackId({ eventType, occurredAt: payload.occurred_at, payload });

  const supabase = getServiceSupabase();

  // Localizar o processo interno pelo external_document_id (ou assignment_id como fallback).
  const { data: process } = await supabase
    .from('rh_signature_processes')
    .select('id')
    .or(
      [
        payload.document_id ? `external_document_id.eq.${payload.document_id}` : null,
        payload.assignment_id ? `external_assignment_id.eq.${payload.assignment_id}` : null,
      ]
        .filter(Boolean)
        .join(','),
    )
    .maybeSingle();

  if (!process) {
    // Nao e erro do remetente: pode ser evento de um documento criado fora deste ambiente
    // (ex.: teste manual no painel da Assinafy). Respondemos 2xx para nao gerar retries
    // infinitos, mas deixamos rastro em log para investigacao.
    logger.warn('Webhook Assinafy sem processo interno correspondente', {
      correlation_id: correlationId,
      document_id: payload.document_id ?? null,
      assignment_id: payload.assignment_id ?? null,
      event: eventType,
    });
    return NextResponse.json({ ok: true, matched: false }, { status: 200 });
  }

  // Deduplicar + persistir cru: a constraint unique(process_id, provider_event_id) faz a
  // deduplicacao valer mesmo sob concorrencia (AC06). payload_hash guardado para auditoria.
  const payloadHash = createHash('sha256').update(rawBody).digest('hex');
  const { error: insertError } = await supabase.from('rh_signature_events').insert({
    process_id: process.id,
    provider_event_id: providerEventId,
    event_type: eventType,
    payload_json: { ...payload, _payload_sha256: payloadHash },
    occurred_at: payload.occurred_at ?? null,
    source: 'webhook',
  });

  if (insertError) {
    if (insertError.code === '23505') {
      // unique_violation = evento duplicado. Retorna 2xx sem duplicar nem reprocessar.
      logger.info('Webhook Assinafy duplicado ignorado', { correlation_id: correlationId, provider_event_id: providerEventId });
      return NextResponse.json({ ok: true, duplicate: true }, { status: 200 });
    }
    logger.error('Falha ao persistir evento de webhook', { correlation_id: correlationId, db_error: insertError.message });
    return NextResponse.json({ ok: false }, { status: 500 });
  }

  // Processar: nunca aplica o status vindo direto do payload — sempre reconsulta a API
  // (webhook acelera, reconciliacao confirma). Falha aqui nao deve travar o ACK: a
  // Assinafy re-tenta entregas e o worker de reconciliacao cobre o que ficar pra tras.
  try {
    const result = await reconcileProcessById(process.id, 'webhook', correlationId);
    if (result.matched && !result.applied) {
      logger.info('Transicao de status ignorada pelo mapper', {
        correlation_id: correlationId,
        process_id: process.id,
        reason: result.reason,
      });
    }
  } catch (error) {
    logger.error('Falha ao reconciliar apos webhook', { correlation_id: correlationId, error: String(error) });
  }

  return NextResponse.json({ ok: true }, { status: 200 });
}
