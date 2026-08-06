#!/usr/bin/env tsx
// Worker de reconciliacao (secao 6): "webhook para rapidez; polling de reconciliacao
// para confiabilidade". Pensado para rodar via cron externo (Vercel Cron / cron do SO):
//   - a cada 15 min, para processos ativos (mode=active, default)
//   - diariamente, para pendencias antigas (mode=daily)
// Retry exponencial com jitter; dead-letter (marca ERRO + integration_run) apos esgotar.
//
// Uso: npm run reconcile -- --mode=active
//      npm run reconcile -- --mode=daily

import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { reconcileProcessById } from '../src/server/reconcile';
import { getServiceSupabase } from '../src/server/supabase';
import { recordIntegrationRun } from '../src/server/integration-runs';
import { logger, newCorrelationId } from '../src/server/logger';

loadDotEnvLocal();

const NON_TERMINAL = ['PROCESSANDO', 'PRONTO_PARA_ENVIO', 'AGUARDANDO_ASSINATURA', 'CERTIFICANDO'];
const MAX_ATTEMPTS = 4;
const BASE_DELAY_MS = 1_000;

type Mode = 'active' | 'daily';

async function main() {
  const mode: Mode = process.argv.includes('--mode=daily') ? 'daily' : 'active';
  const supabase = getServiceSupabase();
  const runCorrelationId = newCorrelationId();

  const cutoffIso =
    mode === 'active'
      ? new Date(Date.now() - 15 * 60 * 1000).toISOString() // ativos: nao sincronizados nos ultimos 15 min
      : new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString(); // pendencias antigas: > 24h sem sync

  let query = supabase
    .from('rh_signature_processes')
    .select('id, normalized_status, last_sync_at')
    .in('normalized_status', NON_TERMINAL)
    .is('superseded_at', null);

  query = mode === 'active' ? query.or(`last_sync_at.is.null,last_sync_at.lt.${cutoffIso}`) : query.lt('last_sync_at', cutoffIso);

  const { data: processes, error } = await query.limit(500);

  if (error) {
    logger.error('Falha ao listar processos para reconciliacao', { correlation_id: runCorrelationId, error: error.message });
    process.exitCode = 1;
    return;
  }

  logger.info('Reconciliacao iniciada', { correlation_id: runCorrelationId, mode, total: processes?.length ?? 0 });

  let succeeded = 0;
  let deadLettered = 0;

  for (const proc of processes ?? []) {
    const outcome = await reconcileWithRetry(proc.id, runCorrelationId);
    if (outcome === 'ok') succeeded += 1;
    else deadLettered += 1;
  }

  logger.info('Reconciliacao concluida', {
    correlation_id: runCorrelationId,
    mode,
    total: processes?.length ?? 0,
    succeeded,
    dead_lettered: deadLettered,
  });
}

async function reconcileWithRetry(processId: string, runCorrelationId: string): Promise<'ok' | 'dead_letter'> {
  let lastError: unknown;

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
    const startedAt = Date.now();
    try {
      await reconcileProcessById(processId, 'reconciliation', runCorrelationId);
      await recordIntegrationRun({
        operation: 'reconcile',
        entityId: processId,
        success: true,
        attempt,
        durationMs: Date.now() - startedAt,
        correlationId: runCorrelationId,
      });
      return 'ok';
    } catch (error) {
      lastError = error;
      await recordIntegrationRun({
        operation: 'reconcile',
        entityId: processId,
        success: false,
        attempt,
        durationMs: Date.now() - startedAt,
        correlationId: runCorrelationId,
        errorCode: error instanceof Error ? error.name : 'unknown',
      });

      if (attempt < MAX_ATTEMPTS) {
        const jitter = Math.random() * BASE_DELAY_MS;
        const delayMs = BASE_DELAY_MS * 2 ** (attempt - 1) + jitter;
        await sleep(delayMs);
      }
    }
  }

  logger.error('Processo movido para dead-letter apos esgotar tentativas', {
    correlation_id: runCorrelationId,
    process_id: processId,
    error: String(lastError),
  });

  const supabase = getServiceSupabase();
  await supabase
    .from('rh_signature_processes')
    .update({
      error_code: 'RECONCILE_EXHAUSTED',
      error_message: lastError instanceof Error ? lastError.message : String(lastError),
    })
    .eq('id', processId);

  return 'dead_letter';
}

function sleep(ms: number) {
  return new Promise((resolvePromise) => setTimeout(resolvePromise, ms));
}

// Loader minimo de .env.local para execucao standalone (fora do runtime do Next).
// Sem dependencia extra, alinhado ao principio "Simples - Lean" da especificacao.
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
    if (!(key in process.env)) {
      process.env[key] = value;
    }
  }
}

main().catch((error) => {
  logger.error('Falha fatal no worker de reconciliacao', { error: String(error) });
  process.exitCode = 1;
});
