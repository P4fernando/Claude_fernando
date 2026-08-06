// Logica de reconciliacao compartilhada entre o handler de webhook, o endpoint de resync
// manual e o worker periodico (secao 3.1, 6.2). Um unico lugar decide se uma transicao de
// status pode ser aplicada e cuida do arquivamento do certificado — assim webhook,
// resync e cron nunca divergem em comportamento.

import { createHash } from 'node:crypto';
import { getDocument, downloadDocumentArtifact } from '@/src/integrations/assinafy/documents';
import { mapProviderStatus, decideTransition, type NormalizedStatus, type StatusTransitionSource } from '@/src/integrations/assinafy/mapper';
import { getServiceSupabase } from './supabase';
import { logger } from './logger';

export type ReconcileResult =
  | { matched: false }
  | { matched: true; applied: boolean; previousStatus: NormalizedStatus; nextStatus: NormalizedStatus; reason?: string };

export async function reconcileProcessById(
  processId: string,
  source: StatusTransitionSource,
  correlationId: string,
): Promise<ReconcileResult> {
  const supabase = getServiceSupabase();

  const { data: process } = await supabase
    .from('rh_signature_processes')
    .select('id, employee_document_id, normalized_status, external_document_id')
    .eq('id', processId)
    .maybeSingle();

  if (!process || !process.external_document_id) {
    return { matched: false };
  }

  const document = await getDocument(process.external_document_id, correlationId);
  const nextStatus = mapProviderStatus(document.data.status);
  const previousStatus = process.normalized_status as NormalizedStatus;
  const decision = decideTransition(previousStatus, nextStatus, source);

  if (!decision.apply) {
    logger.info('Reconciliacao nao aplicou transicao', {
      correlation_id: correlationId,
      process_id: process.id,
      source,
      reason: decision.reason,
    });
    // last_sync_at avanca mesmo sem mudar o status, para nao aparecer como "sem sync".
    await supabase.from('rh_signature_processes').update({ last_sync_at: new Date().toISOString() }).eq('id', process.id);
    return { matched: true, applied: false, previousStatus, nextStatus, reason: decision.reason };
  }

  await supabase
    .from('rh_signature_processes')
    .update({
      provider_status: document.data.status,
      normalized_status: nextStatus,
      last_sync_at: new Date().toISOString(),
      ...(nextStatus === 'CONCLUIDO' ? { completed_at: new Date().toISOString() } : {}),
    })
    .eq('id', process.id);

  await supabase.from('rh_employee_documents').update({ status: nextStatus }).eq('id', process.employee_document_id);

  if (nextStatus === 'CONCLUIDO') {
    await archiveCertificateIfMissing(process.id, process.employee_document_id, process.external_document_id, correlationId);
  }

  return { matched: true, applied: true, previousStatus, nextStatus };
}

export async function archiveCertificateIfMissing(
  processId: string,
  employeeDocumentId: string,
  externalDocumentId: string,
  correlationId: string,
) {
  const supabase = getServiceSupabase();

  const { data: existingFile } = await supabase
    .from('rh_document_files')
    .select('id')
    .eq('employee_document_id', employeeDocumentId)
    .eq('kind', 'certificated')
    .maybeSingle();

  if (existingFile) return; // AC08 ja satisfeito para este documento.

  try {
    const { buffer } = await downloadDocumentArtifact(externalDocumentId, 'certificated', correlationId);
    const sha256 = createHash('sha256').update(buffer).digest('hex');
    const storagePath = `rh-documentos/${employeeDocumentId}/certificated.pdf`;

    const { error: uploadError } = await supabase.storage
      .from('rh-documentos')
      .upload(storagePath, buffer, { contentType: 'application/pdf', upsert: true });
    if (uploadError) throw uploadError;

    await supabase.from('rh_document_files').upsert(
      {
        employee_document_id: employeeDocumentId,
        kind: 'certificated',
        storage_path: storagePath,
        mime_type: 'application/pdf',
        size_bytes: buffer.byteLength,
        sha256,
        provider_artifact: 'certificated',
      },
      { onConflict: 'employee_document_id,kind' },
    );

    logger.info('Certificado arquivado', { correlation_id: correlationId, process_id: processId, sha256 });
  } catch (error) {
    // PDF certificado ausente/erro no download: manter CERTIFICANDO e tentar de novo depois
    // (secao 9.1) — nunca concluir o arquivo local sem o PDF real.
    logger.error('Falha ao arquivar certificado', { correlation_id: correlationId, process_id: processId, error: String(error) });
  }
}
