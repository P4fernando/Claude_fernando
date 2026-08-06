'use client';

// Tela "Configuracao" (secao 8): conexao, workspace, webhook, catalogo, templates, tags.
// Acoes: testar conexao e salvar parametros. Segredos (API key, webhook secret) NUNCA
// aparecem aqui — vivem apenas em .env.local no backend (secao 1.2 / 9).

import { useEffect, useState } from 'react';
import { Card } from '@/components/Card';

type SmokeTestResult = {
  ok: boolean;
  correlationId?: string;
  evidence?: {
    T01_self: { id: string; email_present: boolean };
    T02_accounts: Array<{ id: string; name: string }>;
    T03_stats_sample: unknown;
  };
  kind?: string;
  status?: number;
  message?: string;
  bloqueio_honesto?: string;
};

type Catalog = {
  documentTypes: Array<{ id: string; name: string; category: string; requires_signature: boolean }>;
};

export default function ConfiguracaoPage() {
  const [testing, setTesting] = useState(false);
  const [result, setResult] = useState<SmokeTestResult | null>(null);
  const [catalog, setCatalog] = useState<Catalog | null>(null);

  useEffect(() => {
    fetch('/api/rh/catalog')
      .then((r) => r.json())
      .then((body) => body.ok && setCatalog(body.data));
  }, []);

  async function handleTest() {
    setTesting(true);
    setResult(null);
    try {
      const res = await fetch('/api/integrations/assinafy/smoke-test');
      const body = await res.json();
      setResult(body);
    } finally {
      setTesting(false);
    }
  }

  return (
    <div className="max-w-3xl space-y-6">
      <h1 className="text-xl font-bold text-slate-900">Configuracao</h1>

      <Card>
        <h2 className="text-sm font-semibold text-slate-900 mb-2">Conexao com a Assinafy</h2>
        <p className="text-sm text-slate-500 mb-4">
          A API key e o segredo do webhook vivem somente em <code className="rounded bg-slate-100 px-1">.env.local</code> no
          backend — nunca neste app. Rode o teste abaixo para confirmar autenticacao (T01), workspace (T02) e leitura de
          KPIs (T03).
        </p>
        <button
          onClick={handleTest}
          disabled={testing}
          className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-700 disabled:opacity-50"
        >
          {testing ? 'Testando...' : 'Testar conexao'}
        </button>

        {result && (
          <div className={`mt-4 rounded-md p-3 text-sm ${result.ok ? 'bg-emerald-50 text-emerald-800' : 'bg-red-50 text-red-800'}`}>
            {result.ok ? (
              <div className="space-y-1">
                <p className="font-medium">Conexao respondeu com sucesso.</p>
                <p>Usuario autenticado: {result.evidence?.T01_self.id}</p>
                <p>Workspaces encontrados: {result.evidence?.T02_accounts.map((a) => a.name).join(', ') || '—'}</p>
                <p className="text-xs text-emerald-700 mt-2">
                  Isso confirma T01-T03. Para declarar a conexao integralmente aprovada, execute tambem T04-T09 via{' '}
                  <code>npm run smoke-test</code> com um colaborador e PDF de teste (BLOQUEIO HONESTO, secao 2.2).
                </p>
              </div>
            ) : (
              <div className="space-y-1">
                <p className="font-medium">Falha: {result.message}</p>
                {result.bloqueio_honesto && <p>{result.bloqueio_honesto}</p>}
              </div>
            )}
          </div>
        )}
      </Card>

      <Card>
        <h2 className="text-sm font-semibold text-slate-900 mb-2">Webhook</h2>
        <p className="text-sm text-slate-500 mb-2">
          Configure na Assinafy (GET/PUT /v1/webhooks/subscriptions) o endpoint publico abaixo, com o header{' '}
          <code className="rounded bg-slate-100 px-1">X-Webhook-Secret</code> igual ao valor de{' '}
          <code className="rounded bg-slate-100 px-1">ASSINAFY_WEBHOOK_SECRET</code>.
        </p>
        <code className="block rounded-md bg-slate-100 px-3 py-2 text-sm text-slate-700">
          {typeof window !== 'undefined' ? window.location.origin : ''}/api/integrations/assinafy/webhook
        </code>
        <p className="mt-2 text-xs text-amber-700">
          PONTO A VALIDAR NO TESTE (secao 6.1): confirme o mecanismo real de assinatura do webhook consultando GET
          /v1/webhooks/event-types no ambiente da conta antes de liberar producao.
        </p>
      </Card>

      <Card>
        <h2 className="text-sm font-semibold text-slate-900 mb-2">Catalogo de tipos documentais</h2>
        <ul className="divide-y divide-slate-100 text-sm">
          {catalog?.documentTypes.map((t) => (
            <li key={t.id} className="flex items-center justify-between py-1.5">
              <span className="text-slate-700">{t.name}</span>
              <span className="text-xs text-slate-400">{t.category}{t.requires_signature ? '' : ' (sem assinatura)'}</span>
            </li>
          ))}
          {!catalog && <li className="py-1.5 text-slate-400">Carregando...</li>}
        </ul>
      </Card>
    </div>
  );
}
