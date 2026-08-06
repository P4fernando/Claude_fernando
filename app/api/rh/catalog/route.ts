// Catalogo de apoio para os formularios (empresas, filiais, colaboradores, tipos
// documentais). Endpoint de leitura simples para preencher selects nas telas do MVP.

import { NextResponse } from 'next/server';
import { getServiceSupabase } from '@/src/server/supabase';

export const dynamic = 'force-dynamic';

export async function GET() {
  const supabase = getServiceSupabase();

  const [companies, branches, employees, documentTypes] = await Promise.all([
    supabase.from('core_companies').select('id, name').order('name'),
    supabase.from('core_branches').select('id, company_id, code, name').order('code'),
    supabase.from('core_employees').select('id, company_id, branch_id, full_name, email').eq('active', true).order('full_name'),
    supabase.from('rh_document_types').select('id, name, category, requires_signature').eq('active', true).order('name'),
  ]);

  const firstError = [companies, branches, employees, documentTypes].find((r) => r.error)?.error;
  if (firstError) {
    return NextResponse.json({ ok: false, message: firstError.message }, { status: 500 });
  }

  return NextResponse.json({
    ok: true,
    data: {
      companies: companies.data ?? [],
      branches: branches.data ?? [],
      employees: employees.data ?? [],
      documentTypes: documentTypes.data ?? [],
    },
  });
}
