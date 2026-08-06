'use client';

// Tela "Documentos" (secao 8): busca por colaborador, tipo, filial, status, datas.

import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { StatusBadge } from '@/components/StatusBadge';
import { Card } from '@/components/Card';

type DocumentRow = {
  id: string;
  title: string;
  status: string;
  created_at: string;
  core_employees: { full_name: string } | null;
  core_branches: { code: string; name: string } | null;
  rh_document_types: { name: string; category: string } | null;
  rh_signature_processes: Array<{ normalized_status: string; sent_at: string | null }>;
};

const STATUS_OPTIONS = [
  'PROCESSANDO',
  'PRONTO_PARA_ENVIO',
  'AGUARDANDO_ASSINATURA',
  'CERTIFICANDO',
  'CONCLUIDO',
  'VENCIDO',
  'RECUSADO',
  'CANCELADO',
  'ERRO',
];

export default function DocumentosPage() {
  return (
    <Suspense fallback={<p className="text-sm text-slate-500">Carregando...</p>}>
      <DocumentosContent />
    </Suspense>
  );
}

function DocumentosContent() {
  const searchParams = useSearchParams();
  const [rows, setRows] = useState<DocumentRow[]>([]);
  const [status, setStatus] = useState(searchParams.get('status') ?? '');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [syncingId, setSyncingId] = useState<string | null>(null);

  async function load() {
    setLoading(true);
    setError(null);
    const params = new URLSearchParams();
    if (status) params.set('status', status);

    try {
      const res = await fetch(`/api/rh/document-requests?${params.toString()}`);
      const body = await res.json();
      if (!res.ok || !body.ok) throw new Error(body.message ?? 'Falha ao listar documentos.');
      setRows(body.data ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro desconhecido');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status]);

  async function handleSync(id: string) {
    setSyncingId(id);
    try {
      await fetch(`/api/rh/document-requests/${id}/resync`, { method: 'POST' });
      await load();
    } finally {
      setSyncingId(null);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-bold text-slate-900">Documentos</h1>
        <Link href="/documentos/novo" className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-700">
          + Nova solicitacao
        </Link>
      </div>

      <div className="flex flex-wrap gap-2">
        <select
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          className="rounded-md border border-slate-300 px-3 py-1.5 text-sm"
        >
          <option value="">Todos os status</option>
          {STATUS_OPTIONS.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
      </div>

      {loading && <p className="text-sm text-slate-500">Carregando...</p>}
      {error && (
        <Card className="border-red-200 bg-red-50 text-red-700 text-sm">
          Nao foi possivel carregar a lista: {error}.
        </Card>
      )}

      {!loading && !error && (
        <Card className="p-0 overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-2">Colaborador</th>
                <th className="px-4 py-2">Tipo</th>
                <th className="px-4 py-2">Filial</th>
                <th className="px-4 py-2">Status</th>
                <th className="px-4 py-2">Criado em</th>
                <th className="px-4 py-2" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-4 py-6 text-center text-slate-400">
                    Nenhum documento encontrado com os filtros atuais.
                  </td>
                </tr>
              )}
              {rows.map((row) => (
                <tr key={row.id} className="hover:bg-slate-50">
                  <td className="px-4 py-2 font-medium text-slate-900">
                    <Link href={`/documentos/${row.id}`} className="hover:underline">
                      {row.core_employees?.full_name ?? '—'}
                    </Link>
                  </td>
                  <td className="px-4 py-2 text-slate-600">{row.rh_document_types?.name ?? '—'}</td>
                  <td className="px-4 py-2 text-slate-600">{row.core_branches?.code ?? '—'}</td>
                  <td className="px-4 py-2">
                    <StatusBadge status={row.status} />
                  </td>
                  <td className="px-4 py-2 text-slate-500">{new Date(row.created_at).toLocaleDateString('pt-BR')}</td>
                  <td className="px-4 py-2 text-right">
                    <button
                      onClick={() => handleSync(row.id)}
                      disabled={syncingId === row.id}
                      className="text-xs font-medium text-slate-600 hover:text-slate-900 disabled:opacity-50"
                    >
                      {syncingId === row.id ? 'Sincronizando...' : 'Sincronizar'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </div>
  );
}
