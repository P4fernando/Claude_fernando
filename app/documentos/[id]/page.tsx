'use client';

// Tela "Detalhe" (secao 8): status, timeline, signatarios, tags, arquivos, erros.
// Acoes: baixar original/certificado/bundle; sincronizar.

import { useEffect, useState, use as usePromise } from 'react';
import Link from 'next/link';
import { StatusBadge } from '@/components/StatusBadge';
import { Card } from '@/components/Card';

type Detail = {
  document: {
    id: string;
    title: string;
    status: string;
    created_at: string;
    issue_date: string | null;
    expires_at: string | null;
    core_employees: { full_name: string; email: string } | null;
    core_branches: { code: string; name: string } | null;
    rh_document_types: { name: string; category: string } | null;
  };
  process: {
    id: string;
    provider_status: string | null;
    normalized_status: string;
    sent_at: string | null;
    completed_at: string | null;
    last_sync_at: string | null;
    error_code: string | null;
    error_message: string | null;
  } | null;
  timeline: Array<{ event_type: string; occurred_at: string | null; received_at: string; source: string }>;
  files: Array<{ kind: string; size_bytes: number | null; sha256: string | null; created_at: string }>;
};

export default function DetalheDocumentoPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = usePromise(params);
  const [detail, setDetail] = useState<Detail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);

  async function load() {
    const res = await fetch(`/api/rh/document-requests/${id}`);
    const body = await res.json();
    if (!res.ok || !body.ok) {
      setError(body.message ?? 'Documento nao encontrado.');
      return;
    }
    setDetail(body.data);
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  async function handleSync() {
    setSyncing(true);
    try {
      await fetch(`/api/rh/document-requests/${id}/resync`, { method: 'POST' });
      await load();
    } finally {
      setSyncing(false);
    }
  }

  if (error) {
    return (
      <Card className="border-red-200 bg-red-50 text-red-700 text-sm">{error}</Card>
    );
  }

  if (!detail) {
    return <p className="text-sm text-slate-500">Carregando...</p>;
  }

  const { document, process, timeline, files } = detail;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <Link href="/documentos" className="text-xs text-slate-400 hover:underline">&larr; Documentos</Link>
          <h1 className="text-xl font-bold text-slate-900">{document.title}</h1>
          <p className="text-sm text-slate-500">
            {document.core_employees?.full_name} &middot; {document.core_branches?.code} &middot; {document.rh_document_types?.name}
          </p>
        </div>
        <div className="flex items-center gap-3">
          <StatusBadge status={document.status} />
          <button onClick={handleSync} disabled={syncing} className="rounded-md border border-slate-300 px-3 py-1.5 text-sm hover:bg-slate-50 disabled:opacity-50">
            {syncing ? 'Sincronizando...' : 'Sincronizar'}
          </button>
        </div>
      </div>

      {process?.error_message && (
        <Card className="border-red-200 bg-red-50 text-red-700 text-sm">
          <strong>Erro:</strong> {process.error_message} {process.error_code ? `(${process.error_code})` : ''}
        </Card>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <h2 className="text-sm font-semibold text-slate-900 mb-3">Processo de assinatura</h2>
          <dl className="space-y-2 text-sm">
            <Row label="Status Assinafy" value={process?.provider_status ?? '—'} />
            <Row label="Enviado em" value={formatDate(process?.sent_at)} />
            <Row label="Concluido em" value={formatDate(process?.completed_at)} />
            <Row label="Ultima sincronizacao" value={formatDate(process?.last_sync_at)} />
            <Row label="Validade" value={formatDate(document.expires_at)} />
          </dl>
        </Card>

        <Card>
          <h2 className="text-sm font-semibold text-slate-900 mb-3">Arquivos</h2>
          {files.length === 0 && <p className="text-sm text-slate-400">Nenhum arquivo arquivado ainda.</p>}
          <ul className="space-y-2">
            {files.map((f) => (
              <li key={f.kind} className="flex items-center justify-between text-sm">
                <span className="capitalize text-slate-700">{f.kind}</span>
                <a
                  href={`/api/rh/document-requests/${id}/download/${f.kind}`}
                  className="text-slate-600 hover:text-slate-900 hover:underline"
                >
                  Baixar
                </a>
              </li>
            ))}
            {!files.some((f) => f.kind === 'original') && (
              <li className="flex items-center justify-between text-sm">
                <span className="text-slate-700">original</span>
                <a href={`/api/rh/document-requests/${id}/download/original`} className="text-slate-600 hover:text-slate-900 hover:underline">
                  Baixar
                </a>
              </li>
            )}
          </ul>
        </Card>
      </div>

      <Card>
        <h2 className="text-sm font-semibold text-slate-900 mb-3">Timeline</h2>
        {timeline.length === 0 && <p className="text-sm text-slate-400">Sem eventos registrados ainda (webhook/reconciliacao).</p>}
        <ol className="space-y-3">
          {timeline.map((event, idx) => (
            <li key={idx} className="flex items-start gap-3 text-sm">
              <span className="mt-0.5 h-2 w-2 flex-shrink-0 rounded-full bg-slate-400" />
              <div>
                <div className="font-medium text-slate-800">{event.event_type}</div>
                <div className="text-xs text-slate-400">
                  {formatDate(event.occurred_at ?? event.received_at)} &middot; origem: {event.source}
                </div>
              </div>
            </li>
          ))}
        </ol>
      </Card>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between">
      <dt className="text-slate-500">{label}</dt>
      <dd className="font-medium text-slate-800">{value}</dd>
    </div>
  );
}

function formatDate(value?: string | null) {
  if (!value) return '—';
  return new Date(value).toLocaleString('pt-BR');
}
