#!/usr/bin/env tsx
// Smoke test T01-T09 (secao 2 e 10.2). Roda SOMENTE contra o sandbox (verifique
// ASSINAFY_BASE_URL antes de rodar) e grava evidencia sanitizada em evidence/.
//
// BLOQUEIO HONESTO: se a chave nao for valida ou o workspace nao estiver liberado, este
// script reporta a falha claramente e NAO deve ser interpretado como conexao aprovada.
//
// Uso:
//   npm run smoke-test -- --pdf ./caminho/para/documento-teste.pdf \
//     --nome "Colaborador Teste" --email "teste@rededepedrabranca.com.br"

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { getSelf, listAccounts, getAccountStats } from '../src/integrations/assinafy/accounts';
import { ensureSigner } from '../src/integrations/assinafy/signers';
import { uploadDocument, getDocument, getDocumentActivities } from '../src/integrations/assinafy/documents';
import { createVirtualAssignment } from '../src/integrations/assinafy/assignments';
import { AssinafyError } from '../src/integrations/assinafy/errors';

loadDotEnvLocal();

type TestResult = { id: string; description: string; ok: boolean; detail: unknown; error?: string };

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const results: TestResult[] = [];

  if (!process.env.ASSINAFY_BASE_URL?.includes('sandbox')) {
    console.warn(
      '\n[AVISO] ASSINAFY_BASE_URL nao parece apontar para o sandbox. Confirme antes de continuar (secao 10.2: rodar smoke test SOMENTE no sandbox).\n',
    );
  }

  await run(results, 'T01', 'Autenticar (GET /v1/users/self)', async () => {
    const self = await getSelf();
    return { id: self.data.id, email_present: Boolean(self.data.email) };
  });

  let accountId: string | null = null;
  await run(results, 'T02', 'Localizar workspace (GET /v1/accounts)', async () => {
    const accounts = await listAccounts();
    accountId = accounts.data[0]?.id ?? null;
    return { accounts: accounts.data.map((a) => ({ id: a.id, name: a.name })) };
  });

  if (!accountId) {
    console.error('\nSem accountId (T02 falhou) — abortando T03 em diante.\n');
    return finish(results);
  }

  await run(results, 'T03', 'Ler KPIs (GET /v1/accounts/{id}/stats)', async () => {
    const stats = await getAccountStats(accountId!, { granularity: 'monthly' });
    return { sample: stats.data.slice(0, 2) };
  });

  if (!args.email || !args.nome) {
    console.warn('\n--nome e --email nao informados: pulando T04-T09 (precisam de um signatario/PDF de teste).\n');
    return finish(results);
  }

  let signerId: string | null = null;
  await run(results, 'T04', 'Criar signatario (POST /v1/accounts/{id}/signers)', async () => {
    const signer = await ensureSigner(accountId!, { full_name: args.nome!, email: args.email! });
    signerId = signer.id;
    return { signerId: signer.id };
  });

  if (!args.pdf || !existsSync(args.pdf)) {
    console.warn('\n--pdf nao informado ou arquivo inexistente: pulando T05-T09 (precisam de um PDF de teste sem dados sensiveis).\n');
    return finish(results);
  }

  let documentId: string | null = null;
  await run(results, 'T05', 'Enviar PDF (POST /v1/accounts/{id}/documents)', async () => {
    const buffer = readFileSync(args.pdf!);
    const uploaded = await uploadDocument(accountId!, { buffer, filename: 'documento-teste.pdf' });
    documentId = uploaded.data.id;
    return { documentId: uploaded.data.id, status: uploaded.data.status };
  });

  if (!documentId || !signerId) return finish(results);

  await run(results, 'T06', 'Solicitar assinatura (POST /v1/documents/{id}/assignments)', async () => {
    const assignment = await createVirtualAssignment({
      documentId: documentId!,
      signerId: signerId!,
      message: 'Smoke test Posto360 x Assinafy - Rede Pedra Branca.',
    });
    return { assignmentId: assignment.data.id };
  });

  await run(results, 'T07', 'Status atual (GET document — webhook real deve ser validado manualmente)', async () => {
    const doc = await getDocument(documentId!);
    return { status: doc.data.status };
  });

  await run(results, 'T08', 'Baixar certificado (pode falhar se ainda nao assinado — esperado neste ponto do teste)', async () => {
    const doc = await getDocument(documentId!);
    if (doc.data.status !== 'certificated') {
      return { skipped: true, reason: `status atual = ${doc.data.status}, ainda nao certificado` };
    }
    return { note: 'Use GET /v1/documents/{id}/download/certificated manualmente apos a assinatura.' };
  });

  await run(results, 'T09', 'Ler auditoria (GET /v1/documents/{id}/activities)', async () => {
    const activities = await getDocumentActivities(documentId!);
    return { total_eventos: activities.data.length };
  });

  return finish(results);
}

async function run(results: TestResult[], id: string, description: string, fn: () => Promise<unknown>) {
  try {
    const detail = await fn();
    results.push({ id, description, ok: true, detail });
    console.log(`[OK]   ${id} — ${description}`);
  } catch (error) {
    const message = error instanceof AssinafyError ? `${error.kind} (HTTP ${error.status})` : String(error);
    results.push({ id, description, ok: false, detail: null, error: message });
    console.error(`[FAIL] ${id} — ${description}: ${message}`);
  }
}

function finish(results: TestResult[]) {
  const allOk = results.every((r) => r.ok);
  const evidenceDir = resolve(process.cwd(), 'evidence');
  if (!existsSync(evidenceDir)) mkdirSync(evidenceDir, { recursive: true });

  const evidencePath = resolve(evidenceDir, `smoke-test-${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
  writeFileSync(evidencePath, JSON.stringify({ ran_at: new Date().toISOString(), results }, null, 2));

  console.log(`\nEvidencia sanitizada salva em: ${evidencePath}`);
  console.log(
    allOk
      ? '\nTodos os testes executados passaram. Isso NAO substitui a revisao humana exigida pelo BLOQUEIO HONESTO (secao 2.2) — confirme manualmente antes de declarar a conexao aprovada.'
      : '\nAlgum teste falhou. Conexao NAO pode ser declarada aprovada (BLOQUEIO HONESTO, secao 2.2).',
  );
  process.exitCode = allOk ? 0 : 1;
}

function parseArgs(argv: string[]) {
  const out: { pdf?: string; nome?: string; email?: string } = {};
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--pdf') out.pdf = argv[++i];
    if (argv[i] === '--nome') out.nome = argv[++i];
    if (argv[i] === '--email') out.email = argv[++i];
  }
  return out;
}

function loadDotEnvLocal() {
  const envPath = resolve(process.cwd(), '.env.local');
  if (!existsSync(envPath)) return;
  const content = readFileSync(envPath, 'utf-8');
  for (const line of content.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIndex = trimmed.indexOf('=');
    if (eqIndex === -1) continue;
    const key = trimmed.slice(0, eqIndex).trim();
    const value = trimmed.slice(eqIndex + 1).trim();
    if (!(key in process.env)) process.env[key] = value;
  }
}

main().catch((error) => {
  console.error('Falha fatal no smoke test:', error);
  process.exitCode = 1;
});
