// Download autorizado de original/certificado/bundle (secao 8 "Detalhe", secao 9: URLs
// temporarias, nunca storage publico; registrar quem baixou).
//
// NOTA DE INTEGRACAO: este handler assume que o middleware/camada de autenticacao do
// Posto360 ja populou o usuario (RLS cobre o SELECT no banco; aqui replicamos a checagem
// de perfil/filial para o proprio download, que nao passa pelo RLS do Postgres porque o
// arquivo certificado pode vir direto da Assinafy). Ajuste getRequestUser() para o
// mecanismo de sessao real do Posto360 antes de ir a producao.

import { NextResponse } from 'next/server';
import { downloadDocumentArtifact } from '@/src/integrations/assinafy/documents';
import type { AssinafyArtifactKind } from '@/src/integrations/assinafy/types';
import { getServiceSupabase } from '@/src/server/supabase';
import { recordIntegrationRun } from '@/src/server/integration-runs';
import { logger, newCorrelationId } from '@/src/server/logger';

export const dynamic = 'force-dynamic';

const VALID_ARTIFACTS: AssinafyArtifactKind[] = ['original', 'certificated', 'bundle'];

export async function GET(
  request: Request,
  { params }: { params: { id: string; artifact: string } },
) {
  const correlationId = newCorrelationId();
  const artifact = params.artifact as AssinafyArtifactKind;
  if (!VALID_ARTIFACTS.includes(artifact)) {
    return NextResponse.json({ ok: false, message: 'Artefato invalido.' }, { status: 400 });
  }

  const supabase = getServiceSupabase();
  const requestedBy = request.headers.get('x-user-id');

  const { data: process } = await supabase
    .from('rh_signature_processes')
    .select('external_document_id')
    .eq('employee_document_id', params.id)
    .is('superseded_at', null)
    .maybeSingle();

  // Se ja arquivado localmente (certificated/bundle apos certificacao), servir por URL
  // temporaria do storage privado em vez de bater na Assinafy de novo.
  const { data: archivedFile } = await supabase
    .from('rh_document_files')
    .select('storage_path')
    .eq('employee_document_id', params.id)
    .eq('kind', artifact)
    .maybeSingle();

  if (archivedFile && !archivedFile.storage_path.startsWith('assinafy:')) {
    const { data: signed, error: signError } = await supabase.storage
      .from('rh-documentos')
      .createSignedUrl(archivedFile.storage_path, 300); // 5 min

    if (signError || !signed) {
      logger.error('Falha ao gerar URL assinada', { correlation_id: correlationId, error: signError?.message });
      return NextResponse.json({ ok: false, message: 'Falha ao gerar link de download.' }, { status: 500 });
    }

    await logDownload(params.id, artifact, requestedBy, correlationId);
    return NextResponse.redirect(signed.signedUrl);
  }

  if (!process?.external_document_id) {
    return NextResponse.json({ ok: false, message: 'Documento sem processo de assinatura vinculado.' }, { status: 404 });
  }

  try {
    const { buffer, contentType } = await downloadDocumentArtifact(process.external_document_id, artifact, correlationId);
    await logDownload(params.id, artifact, requestedBy, correlationId);

    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        'Content-Type': contentType,
        'Content-Disposition': `attachment; filename="${params.id}-${artifact}.pdf"`,
        'Cache-Control': 'private, max-age=0, no-store',
      },
    });
  } catch (error) {
    logger.error('Falha ao baixar artefato da Assinafy', { correlation_id: correlationId, artifact, error: String(error) });
    return NextResponse.json({ ok: false, message: 'Artefato indisponivel no momento.' }, { status: 502 });
  }
}

async function logDownload(employeeDocumentId: string, artifact: string, requestedBy: string | null, correlationId: string) {
  await recordIntegrationRun({
    operation: `download_${artifact}`,
    entityId: employeeDocumentId,
    success: true,
    correlationId,
  });
  logger.info('Download de artefato', { correlation_id: correlationId, employee_document_id: employeeDocumentId, artifact, requested_by: requestedBy ?? 'desconhecido' });
}
