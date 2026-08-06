'use client';

// Tela "Ficha colaborador" (secao 8): documentos obrigatorios, presentes, pendentes e
// vencimentos. Acoes: criar solicitacao e abrir documento.

import { useEffect, useState, use as usePromise } from 'react';
import Link from 'next/link';
import { StatusBadge } from '@/components/StatusBadge';
import { Card } from '@/components/Card';

type FichaData = {
  employee: { id: string; full_name: string; email: string | null; core_branches: { code: string; name: string } | null };
  documents: Array<{ id: string; title: string; status: string; expires_at: string | null; rh_document_types: { name: string } | null }>;
  missing_required_types: Array<{ id: string; name: string; category: string }>;
  upcoming_expirations: Array<{ id: string; title: string; expires_at: string }>;
};

export default function FichaColaboradorPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = usePromise(params);
  const [data, setData] = useState<FichaData | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch(`/api/rh/employees/${id}`)
      .then(async (res) => {
        const body = await res.json();
        if (!res.ok || !body.ok) throw new Error(body.message ?? 'Colaborador nao encontrado.');
        setData(body.data);
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Erro desconhecido'));
  }, [id]);

  if (error) return <Card className="border-red-200 bg-red-50 text-red-700 text-sm">{error}</Card>;
  if (!data) return <p className="text-sm text-slate-500">Carregando...</p>;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-slate-900">{data.employee.full_name}</h1>
          <p className="text-sm text-slate-500">
            {data.employee.email ?? 'sem e-mail cadastrado'} &middot; {data.employee.core_branches?.code}
          </p>
        </div>
        <Link href="/documentos/novo" className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-700">
          + Nova solicitacao
        </Link>
      </div>

      {data.missing_required_types.length > 0 && (
        <Card className="border-red-200 bg-red-50">
          <h2 className="text-sm font-semibold text-red-800 mb-2">Documentos obrigatorios ausentes</h2>
          <ul className="text-sm text-red-700 space-y-1">
            {data.missing_required_types.map((t) => (
              <li key={t.id}>&bull; {t.name}</li>
            ))}
          </ul>
        </Card>
      )}

      {data.upcoming_expirations.length > 0 && (
        <Card className="border-amber-200 bg-amber-50">
          <h2 className="text-sm font-semibold text-amber-800 mb-2">Vencimentos proximos (30 dias)</h2>
          <ul className="text-sm text-amber-700 space-y-1">
            {data.upcoming_expirations.map((d) => (
              <li key={d.id}>
                &bull; {d.title} — vence em {new Date(d.expires_at).toLocaleDateString('pt-BR')}
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Card className="p-0 overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-left text-xs uppercase text-slate-500">
            <tr>
              <th className="px-4 py-2">Documento</th>
              <th className="px-4 py-2">Tipo</th>
              <th className="px-4 py-2">Status</th>
              <th className="px-4 py-2">Validade</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {data.documents.length === 0 && (
              <tr>
                <td colSpan={4} className="px-4 py-6 text-center text-slate-400">
                  Nenhum documento registrado para este colaborador.
                </td>
              </tr>
            )}
            {data.documents.map((doc) => (
              <tr key={doc.id} className="hover:bg-slate-50">
                <td className="px-4 py-2 font-medium text-slate-900">
                  <Link href={`/documentos/${doc.id}`} className="hover:underline">{doc.title}</Link>
                </td>
                <td className="px-4 py-2 text-slate-600">{doc.rh_document_types?.name ?? '—'}</td>
                <td className="px-4 py-2">
                  <StatusBadge status={doc.status} />
                </td>
                <td className="px-4 py-2 text-slate-500">
                  {doc.expires_at ? new Date(doc.expires_at).toLocaleDateString('pt-BR') : '—'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
