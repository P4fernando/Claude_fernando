'use client';

// Dashboard gestor - RH / Documentos (secao 7). Filtros preservados ao abrir cada lista
// (secao 8.1: "todo card deve abrir a lista que o compõe, com filtros preservados").

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Card, StatCard } from '@/components/Card';

type Summary = {
  cards: {
    aguardando_assinatura: number;
    concluidos_periodo: number;
    vencidos: number;
    recusados: number;
    sem_atualizacao: number;
    taxa_conclusao: number | null;
    tempo_medio_ate_assinar_horas: number | null;
  };
  pendencias_por_filial: Array<{ branch: string; pendentes: number }>;
  pendencias_por_idade: Record<string, number>;
  total_documentos_periodo: number;
};

export default function DashboardPage() {
  const [summary, setSummary] = useState<Summary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch('/api/rh/dashboard/summary')
      .then(async (res) => {
        const body = await res.json();
        if (!res.ok || !body.ok) throw new Error(body.message ?? 'Falha ao carregar dashboard.');
        setSummary(body.data);
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Erro desconhecido'))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-bold text-slate-900">Dashboard &middot; RH / Documentos</h1>
        <Link href="/documentos/novo" className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-700">
          + Nova solicitacao
        </Link>
      </div>

      {loading && <p className="text-sm text-slate-500">Carregando indicadores...</p>}
      {error && (
        <Card className="border-red-200 bg-red-50 text-red-700 text-sm">
          Nao foi possivel carregar o dashboard: {error}. Verifique se o Supabase esta configurado (.env.local) e as
          migrations aplicadas.
        </Card>
      )}

      {summary && (
        <>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
            <StatCard label="Aguardando assinatura" value={summary.cards.aguardando_assinatura} tone="amber" onClick={() => go('AGUARDANDO_ASSINATURA')} />
            <StatCard label="Concluidos no periodo" value={summary.cards.concluidos_periodo} tone="green" onClick={() => go('CONCLUIDO')} />
            <StatCard label="Vencidos" value={summary.cards.vencidos} tone="red" onClick={() => go('VENCIDO')} />
            <StatCard label="Recusados" value={summary.cards.recusados} tone="red" onClick={() => go('RECUSADO')} />
            <StatCard label="Sem atualizacao" value={summary.cards.sem_atualizacao} tone="amber" />
            <StatCard
              label="Taxa de conclusao"
              value={summary.cards.taxa_conclusao !== null ? `${Math.round(summary.cards.taxa_conclusao * 100)}%` : '—'}
            />
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <h2 className="text-sm font-semibold text-slate-900 mb-3">Pendencias por filial</h2>
              {summary.pendencias_por_filial.length === 0 && <p className="text-sm text-slate-400">Sem pendencias no periodo.</p>}
              <ul className="space-y-2">
                {summary.pendencias_por_filial.map((item) => (
                  <li key={item.branch} className="flex items-center justify-between text-sm">
                    <span className="text-slate-600">{item.branch}</span>
                    <span className="font-semibold text-slate-900">{item.pendentes}</span>
                  </li>
                ))}
              </ul>
            </Card>

            <Card>
              <h2 className="text-sm font-semibold text-slate-900 mb-3">Pendencias por idade</h2>
              <ul className="space-y-2">
                {Object.entries(summary.pendencias_por_idade).map(([bucket, count]) => (
                  <li key={bucket} className="flex items-center justify-between text-sm">
                    <span className="text-slate-600">{bucket} dias</span>
                    <span className="font-semibold text-slate-900">{count}</span>
                  </li>
                ))}
              </ul>
            </Card>
          </div>

          <Card className="text-xs text-slate-400">
            Funil documental completo (enviado &rarr; visualizado &rarr; assinado &rarr; certificado) e evolucao de 12
            meses usam GET /v1/accounts/{'{id}'}/stats da Assinafy — disponivel apos o T03 do smoke test rodar contra o
            sandbox/producao real. Tela de Configuracao permite testar a conexao.
          </Card>
        </>
      )}
    </div>
  );
}

function go(status: string) {
  window.location.href = `/documentos?status=${status}`;
}
