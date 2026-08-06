// Tela "Nova solicitacao" (secao 8) e "Documentos" (listagem). Fluxo principal ponta a
// ponta descrito na secao 3.1: valida -> localiza/cria signatario -> envia PDF -> cria
// assignment virtual -> persiste tudo com idempotencia (secao 4.2, AC03-AC05).

import { createHash } from 'node:crypto';
import { NextResponse } from 'next/server';
import { ensureSigner } from '@/src/integrations/assinafy/signers';
import { uploadDocument } from '@/src/integrations/assinafy/documents';
import { createVirtualAssignment } from '@/src/integrations/assinafy/assignments';
import { getAssinafyAccountId } from '@/src/integrations/assinafy/client';
import { AssinafyError } from '@/src/integrations/assinafy/errors';
import { mapProviderStatus } from '@/src/integrations/assinafy/mapper';
import { buildSignatureIdempotencyKey } from '@/src/server/idempotency';
import { getServiceSupabase } from '@/src/server/supabase';
import { logger, newCorrelationId } from '@/src/server/logger';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const supabase = getServiceSupabase();
  const url = new URL(request.url);
  const params = url.searchParams;

  let query = supabase
    .from('rh_employee_documents')
    .select(
      `id, title, status, issue_date, expires_at, created_at,
       company_id, branch_id, employee_id, document_type_id,
       core_employees ( full_name ),
       core_branches ( code, name ),
       rh_document_types ( name, category ),
       rh_signature_processes ( normalized_status, sent_at, completed_at, last_sync_at )`,
    )
    .order('created_at', { ascending: false })
    .limit(200);

  if (params.get('company_id')) query = query.eq('company_id', params.get('company_id')!);
  if (params.get('branch_id')) query = query.eq('branch_id', params.get('branch_id')!);
  if (params.get('employee_id')) query = query.eq('employee_id', params.get('employee_id')!);
  if (params.get('document_type_id')) query = query.eq('document_type_id', params.get('document_type_id')!);
  if (params.get('status')) query = query.eq('status', params.get('status')!);
  if (params.get('from')) query = query.gte('created_at', params.get('from')!);
  if (params.get('to')) query = query.lte('created_at', params.get('to')!);

  const { data, error } = await query;
  if (error) {
    return NextResponse.json({ ok: false, message: error.message }, { status: 500 });
  }
  return NextResponse.json({ ok: true, data });
}

export async function POST(request: Request) {
  const correlationId = newCorrelationId();
  const supabase = getServiceSupabase();

  const form = await request.formData();
  const companyId = String(form.get('company_id') ?? '');
  const branchId = String(form.get('branch_id') ?? '');
  const employeeId = String(form.get('employee_id') ?? '');
  const documentTypeId = String(form.get('document_type_id') ?? '');
  const title = String(form.get('title') ?? '');
  const message = String(form.get('message') ?? 'Rede Pedra Branca: documento disponivel para assinatura.');
  const expiresAt = form.get('expires_at') ? String(form.get('expires_at')) : undefined;
  const file = form.get('file');
  const createdBy = form.get('created_by') ? String(form.get('created_by')) : null;

  if (!companyId || !branchId || !employeeId || !documentTypeId || !title || !(file instanceof File)) {
    return NextResponse.json(
      { ok: false, message: 'Campos obrigatorios: company_id, branch_id, employee_id, document_type_id, title, file (PDF).' },
      { status: 400 },
    );
  }
  if (file.type !== 'application/pdf') {
    return NextResponse.json({ ok: false, message: 'Apenas arquivos PDF sao aceitos.' }, { status: 400 });
  }

  const { data: employee, error: employeeError } = await supabase
    .from('core_employees')
    .select('id, full_name, email, phone, company_id, branch_id')
    .eq('id', employeeId)
    .maybeSingle();

  if (employeeError || !employee) {
    return NextResponse.json({ ok: false, message: 'Colaborador nao encontrado.' }, { status: 404 });
  }
  if (!employee.email) {
    return NextResponse.json(
      { ok: false, message: 'Colaborador sem e-mail cadastrado; verificacao por e-mail e obrigatoria no MVP (secao 5.2).' },
      { status: 422 },
    );
  }

  const fileBuffer = Buffer.from(await file.arrayBuffer());
  const fileSha256 = createHash('sha256').update(fileBuffer).digest('hex');

  // 1) Cria (ou reaproveita) o registro documental interno.
  const { data: employeeDocument, error: documentInsertError } = await supabase
    .from('rh_employee_documents')
    .insert({
      company_id: companyId,
      branch_id: branchId,
      employee_id: employeeId,
      document_type_id: documentTypeId,
      title,
      status: 'PROCESSANDO',
      created_by: createdBy,
    })
    .select('id')
    .single();

  if (documentInsertError || !employeeDocument) {
    return NextResponse.json({ ok: false, message: documentInsertError?.message ?? 'Falha ao criar documento.' }, { status: 500 });
  }

  const idempotencyKey = buildSignatureIdempotencyKey({
    employeeDocumentId: employeeDocument.id,
    operation: 'send_for_signature',
    fileVersion: fileSha256,
  });

  try {
    // 2) Signatario: procura vinculo interno antes de bater na Assinafy (secao 4.2).
    const accountId = getAssinafyAccountId();
    const { data: existingSigner } = await supabase
      .from('rh_provider_signers')
      .select('external_signer_id')
      .eq('employee_id', employeeId)
      .eq('provider', 'assinafy')
      .maybeSingle();

    const signer = existingSigner
      ? { id: existingSigner.external_signer_id }
      : await ensureSigner(accountId, { full_name: employee.full_name, email: employee.email, phone: employee.phone ?? undefined }, correlationId);

    if (!existingSigner) {
      await supabase.from('rh_provider_signers').upsert(
        {
          employee_id: employeeId,
          provider: 'assinafy',
          external_signer_id: signer.id,
          email_snapshot: employee.email,
          phone_snapshot: employee.phone,
          synced_at: new Date().toISOString(),
        },
        { onConflict: 'employee_id,provider' },
      );
    }

    // 3) Upload do PDF.
    const uploaded = await uploadDocument(accountId, { buffer: fileBuffer, filename: `${title}.pdf` }, correlationId);
    const documentId = uploaded.data.id;

    // 4) Assignment virtual por e-mail (unico method suportado no MVP - secao 5.2).
    const assignment = await createVirtualAssignment(
      { documentId, signerId: signer.id, message, ...(expiresAt ? { expiresAt } : {}) },
      correlationId,
    );

    const normalizedStatus = mapProviderStatus(uploaded.data.status);

    const { data: process, error: processError } = await supabase
      .from('rh_signature_processes')
      .insert({
        employee_document_id: employeeDocument.id,
        provider: 'assinafy',
        external_document_id: documentId,
        external_assignment_id: assignment.data.id,
        external_signer_id: signer.id,
        provider_status: uploaded.data.status,
        normalized_status: normalizedStatus,
        sent_at: new Date().toISOString(),
        idempotency_key: idempotencyKey,
      })
      .select('id')
      .single();

    if (processError) {
      throw new Error(`Falha ao persistir processo de assinatura: ${processError.message}`);
    }

    await supabase.from('rh_employee_documents').update({ status: normalizedStatus }).eq('id', employeeDocument.id);
    await supabase.from('rh_document_files').insert({
      employee_document_id: employeeDocument.id,
      kind: 'original',
      storage_path: `assinafy:${documentId}`,
      mime_type: 'application/pdf',
      size_bytes: fileBuffer.byteLength,
      sha256: fileSha256,
      provider_artifact: 'original',
    });

    return NextResponse.json({
      ok: true,
      correlationId,
      data: { employeeDocumentId: employeeDocument.id, processId: process.id, documentId, assignmentId: assignment.data.id, status: normalizedStatus },
    });
  } catch (error) {
    // Marca o documento como ERRO em vez de deixa-lo preso em PROCESSANDO (secao 3.2 / 9.1).
    await supabase
      .from('rh_employee_documents')
      .update({ status: 'ERRO' })
      .eq('id', employeeDocument.id);

    logger.error('Falha no fluxo de nova solicitacao', { correlation_id: correlationId, error: String(error) });

    if (error instanceof AssinafyError) {
      return NextResponse.json(
        { ok: false, correlationId, kind: error.kind, status: error.status, message: error.message },
        { status: error.status >= 400 && error.status < 600 ? error.status : 502 },
      );
    }
    return NextResponse.json(
      { ok: false, correlationId, message: error instanceof Error ? error.message : 'Erro desconhecido' },
      { status: 500 },
    );
  }
}
