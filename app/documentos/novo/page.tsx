'use client';

// Tela "Nova solicitacao" (secao 8): colaborador, tipo, PDF/template, signatarios, ordem,
// mensagem, validade. Envia multipart direto para POST /api/rh/document-requests, que
// orquestra Assinafy de ponta a ponta (secao 3.1).

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Card } from '@/components/Card';

type Catalog = {
  companies: Array<{ id: string; name: string }>;
  branches: Array<{ id: string; company_id: string; code: string; name: string }>;
  employees: Array<{ id: string; company_id: string; branch_id: string; full_name: string; email: string | null }>;
  documentTypes: Array<{ id: string; name: string; category: string; requires_signature: boolean }>;
};

export default function NovaSolicitacaoPage() {
  const router = useRouter();
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [companyId, setCompanyId] = useState('');
  const [branchId, setBranchId] = useState('');
  const [employeeId, setEmployeeId] = useState('');
  const [documentTypeId, setDocumentTypeId] = useState('');
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('Rede Pedra Branca: documento disponivel para assinatura.');
  const [expiresAt, setExpiresAt] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch('/api/rh/catalog')
      .then((r) => r.json())
      .then((body) => {
        if (body.ok) setCatalog(body.data);
      });
  }, []);

  const branchOptions = catalog?.branches.filter((b) => !companyId || b.company_id === companyId) ?? [];
  const employeeOptions = catalog?.employees.filter((e) => !branchId || e.branch_id === branchId) ?? [];

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (!companyId || !branchId || !employeeId || !documentTypeId || !title || !file) {
      setError('Preencha todos os campos obrigatorios e selecione um PDF.');
      return;
    }

    const form = new FormData();
    form.set('company_id', companyId);
    form.set('branch_id', branchId);
    form.set('employee_id', employeeId);
    form.set('document_type_id', documentTypeId);
    form.set('title', title);
    form.set('message', message);
    if (expiresAt) form.set('expires_at', new Date(expiresAt).toISOString());
    form.set('file', file);

    setSubmitting(true);
    try {
      const res = await fetch('/api/rh/document-requests', { method: 'POST', body: form });
      const body = await res.json();
      if (!res.ok || !body.ok) throw new Error(body.message ?? 'Falha ao criar solicitacao.');
      router.push(`/documentos/${body.data.employeeDocumentId}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro desconhecido');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="max-w-2xl space-y-4">
      <h1 className="text-xl font-bold text-slate-900">Nova solicitacao de assinatura</h1>

      <Card>
        <form onSubmit={handleSubmit} className="space-y-4">
          <Field label="Empresa">
            <select value={companyId} onChange={(e) => { setCompanyId(e.target.value); setBranchId(''); setEmployeeId(''); }} className={inputClass} required>
              <option value="">Selecione...</option>
              {catalog?.companies.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </Field>

          <Field label="Filial">
            <select value={branchId} onChange={(e) => { setBranchId(e.target.value); setEmployeeId(''); }} className={inputClass} required disabled={!companyId}>
              <option value="">Selecione...</option>
              {branchOptions.map((b) => (
                <option key={b.id} value={b.id}>{b.code} — {b.name}</option>
              ))}
            </select>
          </Field>

          <Field label="Colaborador">
            <select value={employeeId} onChange={(e) => setEmployeeId(e.target.value)} className={inputClass} required disabled={!branchId}>
              <option value="">Selecione...</option>
              {employeeOptions.map((emp) => (
                <option key={emp.id} value={emp.id}>{emp.full_name}{emp.email ? '' : ' (sem e-mail — obrigatorio)'}</option>
              ))}
            </select>
          </Field>

          <Field label="Tipo documental">
            <select value={documentTypeId} onChange={(e) => setDocumentTypeId(e.target.value)} className={inputClass} required>
              <option value="">Selecione...</option>
              {catalog?.documentTypes.map((dt) => (
                <option key={dt.id} value={dt.id}>{dt.name}</option>
              ))}
            </select>
          </Field>

          <Field label="Titulo do documento">
            <input value={title} onChange={(e) => setTitle(e.target.value)} className={inputClass} placeholder="Ex.: Contrato de trabalho - Ago/2026" required />
          </Field>

          <Field label="Mensagem ao signatario">
            <textarea value={message} onChange={(e) => setMessage(e.target.value)} className={inputClass} rows={2} />
          </Field>

          <Field label="Validade (opcional)">
            <input type="date" value={expiresAt} onChange={(e) => setExpiresAt(e.target.value)} className={inputClass} />
          </Field>

          <Field label="PDF">
            <input type="file" accept="application/pdf" onChange={(e) => setFile(e.target.files?.[0] ?? null)} className={inputClass} required />
            <p className="mt-1 text-xs text-slate-400">Ate 25 MB e 2.000 paginas (limite da Assinafy).</p>
          </Field>

          {error && <p className="text-sm text-red-600">{error}</p>}

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-700 disabled:opacity-50"
          >
            {submitting ? 'Enviando para assinatura...' : 'Enviar para assinatura'}
          </button>
        </form>
      </Card>
    </div>
  );
}

const inputClass = 'w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-slate-500 focus:outline-none';

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-sm font-medium text-slate-700">{label}</span>
      {children}
    </label>
  );
}
