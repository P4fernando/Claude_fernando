// Dashboard gestor - RH / Documentos (secao 7). Objetivo: em menos de 10s o gestor sabe
// o que esta pendente, onde, ha quanto tempo, quem precisa agir e se a integracao esta
// saudavel. Agregacao feita aqui a partir das tabelas internas do Posto360 (secao 7.4:
// "para recortes por filial, colaborador e tipo, calcular a partir das relacoes internas
// — nao inventar granularidade que o endpoint de stats nao fornece").

import { NextResponse } from 'next/server';
import { getServiceSupabase } from '@/src/server/supabase';

export const dynamic = 'force-dynamic';

const SYNC_STALE_HOURS = 6;
const NON_TERMINAL: string[] = ['PROCESSANDO', 'PRONTO_PARA_ENVIO', 'AGUARDANDO_ASSINATURA', 'CERTIFICANDO'];

export async function GET(request: Request) {
  const supabase = getServiceSupabase();
  const url = new URL(request.url);
  const companyId = url.searchParams.get('company_id');
  const branchId = url.searchParams.get('branch_id');
  const from = url.searchParams.get('from');
  const to = url.searchParams.get('to');

  let documentsQuery = supabase
    .from('rh_employee_documents')
    .select(
      'id, status, branch_id, core_branches ( code, name ), rh_signature_processes ( sent_at, completed_at, last_sync_at, normalized_status )',
    );

  if (companyId) documentsQuery = documentsQuery.eq('company_id', companyId);
  if (branchId) documentsQuery = documentsQuery.eq('branch_id', branchId);
  if (from) documentsQuery = documentsQuery.gte('created_at', from);
  if (to) documentsQuery = documentsQuery.lte('created_at', to);

  const { data: documents, error } = await documentsQuery;
  if (error) {
    return NextResponse.json({ ok: false, message: error.message }, { status: 500 });
  }

  const rows = documents ?? [];
  const now = Date.now();
  const staleThresholdMs = SYNC_STALE_HOURS * 60 * 60 * 1000;

  let aguardandoAssinatura = 0;
  let concluidos = 0;
  let vencidos = 0;
  let recusados = 0;
  let semAtualizacao = 0;
  let enviados = 0;
  const tempoAteAssinarMs: number[] = [];
  const idadeBuckets = { '0-2': 0, '3-7': 0, '8-15': 0, '>15': 0 };
  const porFilial = new Map<string, { branch: string; pendentes: number }>();

  for (const doc of rows) {
    const branchLabel = (doc.core_branches as { code?: string; name?: string } | null)?.code ?? 'sem-filial';
    const process = Array.isArray(doc.rh_signature_processes) ? doc.rh_signature_processes[0] : doc.rh_signature_processes;

    if (doc.status === 'AGUARDANDO_ASSINATURA') aguardandoAssinatura += 1;
    if (doc.status === 'CONCLUIDO') concluidos += 1;
    if (doc.status === 'VENCIDO') vencidos += 1;
    if (doc.status === 'RECUSADO') recusados += 1;

    if (process?.sent_at) {
      enviados += 1;
      if (process.completed_at) {
        tempoAteAssinarMs.push(new Date(process.completed_at).getTime() - new Date(process.sent_at).getTime());
      }
      if (NON_TERMINAL.includes(doc.status)) {
        const ageDays = (now - new Date(process.sent_at).getTime()) / (1000 * 60 * 60 * 24);
        if (ageDays <= 2) idadeBuckets['0-2'] += 1;
        else if (ageDays <= 7) idadeBuckets['3-7'] += 1;
        else if (ageDays <= 15) idadeBuckets['8-15'] += 1;
        else idadeBuckets['>15'] += 1;

        const entry = porFilial.get(branchLabel) ?? { branch: branchLabel, pendentes: 0 };
        entry.pendentes += 1;
        porFilial.set(branchLabel, entry);
      }
    }

    if (
      process?.last_sync_at &&
      NON_TERMINAL.includes(doc.status) &&
      now - new Date(process.last_sync_at).getTime() > staleThresholdMs
    ) {
      semAtualizacao += 1;
    }
  }

  const tempoMedioMs = tempoAteAssinarMs.length
    ? tempoAteAssinarMs.reduce((sum, ms) => sum + ms, 0) / tempoAteAssinarMs.length
    : null;

  return NextResponse.json({
    ok: true,
    data: {
      cards: {
        aguardando_assinatura: aguardandoAssinatura,
        concluidos_periodo: concluidos,
        vencidos,
        recusados,
        sem_atualizacao: semAtualizacao,
        taxa_conclusao: enviados > 0 ? Number((concluidos / enviados).toFixed(4)) : null,
        tempo_medio_ate_assinar_horas: tempoMedioMs !== null ? Number((tempoMedioMs / 3_600_000).toFixed(1)) : null,
      },
      pendencias_por_filial: Array.from(porFilial.values()).sort((a, b) => b.pendentes - a.pendentes),
      pendencias_por_idade: idadeBuckets,
      total_documentos_periodo: rows.length,
    },
  });
}
