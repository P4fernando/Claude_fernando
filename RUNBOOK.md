# Runbook &mdash; Conexao Posto360 &times; Assinafy

Este runbook cobre o teste de conexao (T01-T09), a matriz de criterios de aceite
(AC01-AC14) e os procedimentos operacionais do modulo de Documentacao de RH. Baseado na
especificacao v1.0 (base 06/08/2026).

## 0. Pre-requisitos (fase "Preparar" do plano)

- [ ] `ASSINAFY_API_KEY` do sandbox (ou producao controlada)
- [ ] `ASSINAFY_BASE_URL=https://sandbox.assinafy.com.br` em `.env.local`
- [ ] Projeto Supabase criado, migrations de `supabase/migrations/` aplicadas
- [ ] URL publica HTTPS do webhook definida e configurada em `ASSINAFY_WEBHOOK_SECRET`
- [ ] E-mail tecnico para avisos de webhook definido
- [ ] Um colaborador e um PDF **sem dados sensiveis reais** para o teste
- [ ] Filial piloto escolhida

Sem o primeiro item marcado, pare aqui: nenhum teste abaixo pode ser executado.

## 1. Smoke test T01-T09

Ordem segura (secao 10.2 da especificacao):

1. `npm run test` &mdash; roda os testes de contrato com fixtures sanitizadas e os
   unitarios do mapper. Devem passar antes de tocar o sandbox real.
2. Confirme que `ASSINAFY_BASE_URL` aponta para o **sandbox**.
3. Rode:
   ```bash
   npm run smoke-test -- --pdf ./caminho/documento-teste.pdf \
     --nome "Colaborador Teste" --email "teste@rededepedrabranca.com.br"
   ```
   Isso executa T01 (self), T02 (accounts), T03 (stats), T04 (signer), T05 (upload),
   T06 (assignment), T07 (status via GET), T08 (verifica se ja certificado &mdash; normal
   estar pendente neste ponto) e T09 (activities). A evidencia sanitizada e salva em
   `evidence/smoke-test-<timestamp>.json` (fora do git).
4. Assine o documento de teste manualmente (fluxo real do signatario) para completar o
   ciclo.
5. Confirme o webhook: configure a URL publica em
   `/api/integrations/assinafy/webhook` no painel da Assinafy (GET/PUT
   `/v1/webhooks/subscriptions`), com o header `X-Webhook-Secret` igual a
   `ASSINAFY_WEBHOOK_SECRET`. **PONTO A VALIDAR NO TESTE:** confirme o mecanismo real de
   autenticidade do webhook (a spec nao fixa o esquema oficial) e consulte
   `GET /v1/webhooks/event-types` no ambiente da conta antes de travar os codigos de
   evento usados por `src/integrations/assinafy/webhooks.ts`.
6. Apos a assinatura, verifique no app (`/documentos/<id>`) se o status avancou para
   `CONCLUIDO` e se o certificado foi arquivado (T08 completo). Se o webhook nao chegar,
   use o botao "Sincronizar" (chama o resync manual) ou rode
   `npm run reconcile -- --mode=active`.
7. Rode duas vezes o mesmo evento de webhook (reenvie manualmente) para provar
   deduplicacao (AC06) &mdash; a segunda chamada deve responder 2xx com
   `{ "duplicate": true }` e nao criar um segundo evento.

### BLOQUEIO HONESTO

So marque a conexao como **aprovada** depois de completar os passos 1-7 acima contra o
sandbox real, com evidencia salva. Receber HTTP 200 isolado nao e suficiente (secao 2 da
especificacao).

## 2. Matriz de criterios de aceite (AC01-AC14)

Preencha apos rodar o smoke test e usar o app manualmente.

| ID | Criterio | Obrigatorio | Status | Evidencia |
|---|---|---|---|---|
| AC01 | API key permanece somente no backend e fora do repositorio/logs | Sim | | grep no repo + revisao de `.gitignore` |
| AC02 | Self e workspace validados no ambiente configurado | Sim | | T01/T02 em `evidence/` |
| AC03 | Signatario vinculado sem duplicidade | Sim | | T04 + segunda chamada sem criar duplicata |
| AC04 | PDF valido enviado, gera `documentId` | Sim | | T05 |
| AC05 | Assignment virtual por e-mail criado e acompanhado | Sim | | T06 + T07 |
| AC06 | Webhook duplicado nao duplica evento nem processo | Sim | | passo 7 acima |
| AC07 | Reconciliacao corrige evento perdido ou atrasado | Sim | | rodar `npm run reconcile` com webhook desligado |
| AC08 | Certificado baixado, hashado, arquivado e autorizado por perfil | Sim | | sha256 em `rh_document_files` |
| AC09 | Dashboard abre listas correspondentes aos seus numeros | Sim | | clicar em cada card |
| AC10 | Filtros por empresa, filial, tipo, status e colaborador funcionam | Sim | | tela Documentos |
| AC11 | Falhas exibem mensagem acionavel e `correlation_id` | Sim | | forcar erro (ex.: PDF invalido) |
| AC12 | RLS impede acesso cruzado entre filiais/empresas | Sim | | testar com dois usuarios de filiais diferentes |
| AC13 | Teste de carga leve e retry nao criam duplicatas | Sim | | reenviar mesma requisicao com a mesma idempotency key |
| AC14 | Evidencias do sandbox e runbook entregues | Sim | | este arquivo + `evidence/` |

## 3. Evidencias a entregar (secao 11.1)

- [ ] Print ou JSON sanitizado de self/accounts/stats (`evidence/smoke-test-*.json`)
- [ ] IDs sanitizados de signer, document e assignment do teste
- [ ] Timeline do documento do upload ate a certificacao (tela Detalhe)
- [ ] Exemplo sanitizado do webhook real e prova de deduplicacao
- [ ] Hash SHA-256 do certificado arquivado e prova de download autorizado
- [ ] Resultado dos testes automatizados (`npm run test`) e esta matriz preenchida

## 4. Tratamento de falhas (operacao)

| Falha | Comportamento esperado no codigo |
|---|---|
| 401/403 | `AssinafyError.kind === 'auth'`; bloquear novas operacoes, alertar credencial/permissao |
| 400/422 | `kind === 'validation'`; nao ha retry automatico; mensagem tratavel ao usuario |
| 404 | `kind === 'not_found'`; marcar divergencia, reconciliar vinculo/ID |
| 429 | `kind === 'rate_limited'`; respeitar `retryAfterSeconds`; backoff com jitter no worker |
| 5xx/timeout | `kind === 'server'`/`'timeout'`; retry seguro e idempotente (worker) |
| Webhook indisponivel | Reconciliacao periodica cobre (worker `reconcile-signatures.ts`) |
| PDF certificado ausente | Mantem `CERTIFICANDO`; tenta de novo na proxima reconciliacao |

## 5. Seguranca e LGPD

- Rotacionar `ASSINAFY_API_KEY` periodicamente; usar chaves separadas para
  sandbox/producao; testar revogacao antes de ir a producao.
- Nunca logar `X-Api-Key`, `Authorization` ou conteudo de PDF (`src/server/logger.ts` ja
  redige chaves conhecidas &mdash; revise antes de adicionar novos campos de log).
- Downloads sempre por URL temporaria (5 min) ou proxy autenticado &mdash; nunca storage
  publico.
- Definir politica de retencao para original, certificado, bundle, eventos e logs
  tecnicos (pendente de decisao RH/Juridico, secao 12).

## 6. Pendencias para iniciar (secao 12 da especificacao)

| Dado/decisao | Responsavel | Situacao |
|---|---|---|
| Chave API do sandbox/producao controlada | Rede Pedra Branca / Assinafy | Pendente |
| Workspace/account a utilizar | Rede Pedra Branca | Descobrir no T02 |
| URL publica HTTPS do webhook | Time tecnico | Criar |
| E-mail tecnico para avisos do webhook | Rede Pedra Branca | Definir |
| Colaborador e PDF sem dados sensiveis para teste | RH | Preparar |
| Filial piloto | Gestao | Sugestao: uma unidade |
| Politica de validade e retencao por tipo | RH / Juridico | Pode evoluir apos MVP |

## 7. Perguntas que o teste deve responder

- A chave permite acessar exatamente quais workspaces e operacoes?
- Qual payload real de cada evento de webhook e como validar sua autenticidade?
- Quais artifacts ficam disponiveis em cada etapa e por quanto tempo?
- Quais limites de rate limit se aplicam ao plano contratado?
- Qual custo real de WhatsApp (fora do MVP, decisao operacional futura)?
- Os templates existentes atendem contrato, advertencia, termo e recibo?
