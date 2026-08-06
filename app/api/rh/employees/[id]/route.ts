// Tela "Ficha colaborador" (secao 8): documentos obrigatorios, presentes, pendentes e
// vencimentos.

import { NextResponse } from 'next/server';
import { getServiceSupabase } from '@/src/server/supabase';

export const dynamic = 'force-dynamic';

export async function GET(_request: Request, { params }: { params: { id: string } }) {
  const supabase = getServiceSupabase();

  const { data: employee, error: employeeError } = await supabase
    .from('core_employees')
    .select('id, full_name, email, company_id, branch_id, core_branches ( code, name )')
    .eq('id', params.id)
    .maybeSingle();

  if (employeeError || !employee) {
    return NextResponse.json({ ok: false, message: 'Colaborador nao encontrado.' }, { status: 404 });
  }

  const { data: documents } = await supabase
    .from('rh_employee_documents')
    .select('id, title, status, expires_at, created_at, document_type_id, rh_document_types ( id, name, category )')
    .eq('employee_id', params.id)
    .order('created_at', { ascending: false });

  const { data: requiredTypes } = await supabase
    .from('rh_document_types')
    .select('id, name, category')
    .eq('requires_signature', true)
    .eq('active', true);

  const presentTypeIds = new Set((documents ?? []).map((d) => d.document_type_id));
  const missingTypes = (requiredTypes ?? []).filter((t) => !presentTypeIds.has(t.id));

  const now = Date.now();
  const upcomingExpirations = (documents ?? []).filter(
    (d) => d.expires_at && new Date(d.expires_at).getTime() > now && new Date(d.expires_at).getTime() - now < 30 * 86_400_000,
  );

  return NextResponse.json({
    ok: true,
    data: {
      employee,
      documents: documents ?? [],
      missing_required_types: missingTypes,
      upcoming_expirations: upcomingExpirations,
    },
  });
}
