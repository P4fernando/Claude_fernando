// Reconciliacao "sob demanda na tela" (secao 6, etapa Reconciliar). Botao "Sincronizar"
// nas telas Documentos/Detalhe (secao 8).

import { NextResponse } from 'next/server';
import { reconcileProcessById } from '@/src/server/reconcile';
import { getServiceSupabase } from '@/src/server/supabase';
import { logger, newCorrelationId } from '@/src/server/logger';

export const dynamic = 'force-dynamic';

export async function POST(_request: Request, { params }: { params: { id: string } }) {
  const correlationId = newCorrelationId();
  const supabase = getServiceSupabase();

  const { data: process } = await supabase
    .from('rh_signature_processes')
    .select('id')
    .eq('employee_document_id', params.id)
    .is('superseded_at', null)
    .maybeSingle();

  if (!process) {
    return NextResponse.json({ ok: false, message: 'Nenhum processo de assinatura ativo para este documento.' }, { status: 404 });
  }

  try {
    const result = await reconcileProcessById(process.id, 'manual', correlationId);
    return NextResponse.json({ ok: true, correlationId, result });
  } catch (error) {
    logger.error('Falha no resync manual', { correlation_id: correlationId, process_id: process.id, error: String(error) });
    return NextResponse.json(
      { ok: false, correlationId, message: error instanceof Error ? error.message : 'Erro desconhecido' },
      { status: 502 },
    );
  }
}
