// Tela "Detalhe" (secao 8): status, timeline, signatarios, tags, arquivos, erros.

import { NextResponse } from 'next/server';
import { getServiceSupabase } from '@/src/server/supabase';

export const dynamic = 'force-dynamic';

export async function GET(_request: Request, { params }: { params: { id: string } }) {
  const supabase = getServiceSupabase();

  const { data: document, error: documentError } = await supabase
    .from('rh_employee_documents')
    .select(
      `*, core_employees ( full_name, email ), core_branches ( code, name ), rh_document_types ( name, category )`,
    )
    .eq('id', params.id)
    .maybeSingle();

  if (documentError || !document) {
    return NextResponse.json({ ok: false, message: 'Documento nao encontrado.' }, { status: 404 });
  }

  const { data: process } = await supabase
    .from('rh_signature_processes')
    .select('*')
    .eq('employee_document_id', params.id)
    .is('superseded_at', null)
    .maybeSingle();

  const { data: events } = process
    ? await supabase
        .from('rh_signature_events')
        .select('event_type, occurred_at, received_at, source, payload_json')
        .eq('process_id', process.id)
        .order('received_at', { ascending: true })
    : { data: [] };

  const { data: files } = await supabase
    .from('rh_document_files')
    .select('kind, storage_path, mime_type, size_bytes, sha256, created_at')
    .eq('employee_document_id', params.id);

  return NextResponse.json({
    ok: true,
    data: {
      document,
      process,
      timeline: events ?? [],
      files: files ?? [],
    },
  });
}
