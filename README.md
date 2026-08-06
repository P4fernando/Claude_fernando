# Posto360 &middot; RH 360 &mdash; Documentacao (MVP)

MVP de Documentacao de RH do Posto360 (Rede Pedra Branca), com a Assinafy como motor de
assinatura eletronica. Implementado conforme a "Especificacao Tecnica &mdash; MVP
Documentacao de RH &mdash; Integracao Posto360 + Assinafy" (v1.0, base 06/08/2026).

**Diretriz do projeto:** Simples &middot; Lean &middot; Facil &middot; Clean.

## Decisao de produto

O Posto360 e o sistema de gestao; a Assinafy e o motor de assinatura eletronica.
Colaborador, filial, tipo documental, obrigacao e alertas pertencem ao Posto360; envio,
coleta de assinaturas, certificacao e evidencia tecnica pertencem a Assinafy.

## Escopo do MVP

**Incluido:** conexao sandbox/producao + health check, cadastro/vinculo de signatario,
upload de PDF + solicitacao de assinatura (`method=virtual`, verificacao por e-mail),
status/atividades/downloads, webhook + reconciliacao + dashboard, permissoes por
perfil/filial (RLS).

**Fora do MVP inicial:** folha de pagamento, admissao digital completa, editor de
documentos no app, assinatura embutida no Posto360, migracao do acervo antigo, WhatsApp
como canal (custo adicional na Assinafy &mdash; entra so apos decisao operacional).

## Stack

- Next.js 14 (App Router) + TypeScript, Tailwind
- Supabase (Postgres + RLS + Storage) para dados internos e arquivos certificados
- Cliente HTTP proprio para a Assinafy API v1 (`src/integrations/assinafy`)
- Vitest para testes de contrato/unitarios

## Estrutura

```
app/                          Telas (App Router) e API routes
  dashboard/                  Dashboard gestor (secao 7)
  documentos/                 Listagem, nova solicitacao, detalhe (secao 8)
  colaboradores/[id]/         Ficha do colaborador
  configuracao/               Teste de conexao, webhook, catalogo
  api/integrations/assinafy/  smoke-test, webhook
  api/rh/                     document-requests, employees, dashboard/summary, catalog

src/integrations/assinafy/    Cliente da Assinafy (client, accounts, signers, documents,
                               assignments, webhooks, mapper, errors, types)
src/server/                   Supabase (service/anon), logger, idempotencia,
                               reconciliacao compartilhada, integration runs

workers/reconcile-signatures.ts   Worker de reconciliacao (cron externo)
scripts/smoke-test.ts             CLI para T01-T09 contra o sandbox

supabase/migrations/          Schema (tabelas do modulo + RLS) &mdash; secao 4 e 9
tests/                        Testes de contrato (fixtures sanitizadas) e do mapper
evidence/                     Saida do smoke test (git-ignored, exceto .gitkeep)
```

## Como rodar

```bash
npm install
cp .env.example .env.local   # preencha com as credenciais do SANDBOX
npm run dev
```

As migrations em `supabase/migrations/` devem ser aplicadas no projeto Supabase (via CLI
`supabase db push` ou pelo SQL editor) antes de usar o app. Elas incluem tabelas de apoio
minimas (`core_companies`, `core_branches`, `core_employees`) para o MVP funcionar de
forma independente &mdash; em producao, aponte essas FKs para o core real do Posto360.

## Variaveis de ambiente

Ver `.env.example`. Regra de ouro: `ASSINAFY_API_KEY` e `SUPABASE_SERVICE_ROLE_KEY`
existem **somente** no backend (`.env.local`, nunca versionado, nunca em log, nunca no
frontend).

## BLOQUEIO HONESTO

Sem uma `ASSINAFY_API_KEY` valida e workspace liberado, este codigo implementa o cliente
e os testes de contrato/simulados, **mas a conexao real com a Assinafy nao foi
declarada aprovada nesta sessao de desenvolvimento**. Antes de ir a producao, execute o
smoke test completo (T01-T09) contra o sandbox e siga o `RUNBOOK.md`.

## Comandos

| Comando | O que faz |
|---|---|
| `npm run dev` | Sobe o app em modo desenvolvimento |
| `npm run build` | Build de producao |
| `npm run test` | Roda os testes (mapper, idempotencia, contrato do client) |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run smoke-test -- --pdf <arquivo> --nome "..." --email "..."` | T01-T09 contra o sandbox, evidencia em `evidence/` |
| `npm run reconcile -- --mode=active\|daily` | Roda o worker de reconciliacao uma vez (agende via cron externo) |

## Referencias

- Assinafy API Reference v1: https://api.assinafy.com.br/v1/docs
- Ver `RUNBOOK.md` para o passo a passo do teste de conexao e a matriz de criterios de
  aceite (AC01-AC14).
