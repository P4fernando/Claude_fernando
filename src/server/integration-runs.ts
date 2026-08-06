// Registro de rh_integration_runs (secao 9.2 - observabilidade minima).

import { getServiceSupabase } from './supabase';
import { logger } from './logger';

export type RecordIntegrationRunInput = {
  operation: string;
  entityId?: string | null;
  requestId?: string | null;
  httpStatus?: number | null;
  durationMs?: number | null;
  attempt?: number;
  success: boolean;
  correlationId?: string | null;
  errorCode?: string | null;
};

export async function recordIntegrationRun(input: RecordIntegrationRunInput): Promise<void> {
  const supabase = getServiceSupabase();
  const { error } = await supabase.from('rh_integration_runs').insert({
    operation: input.operation,
    entity_id: input.entityId ?? null,
    request_id: input.requestId ?? null,
    http_status: input.httpStatus ?? null,
    duration_ms: input.durationMs ?? null,
    attempt: input.attempt ?? 1,
    success: input.success,
    correlation_id: input.correlationId ?? null,
    error_code: input.errorCode ?? null,
  });

  if (error) {
    // Observabilidade nunca deve derrubar o fluxo principal — apenas loga a falha.
    logger.error('Falha ao gravar rh_integration_runs', { operation: input.operation, db_error: error.message });
  }
}
