// T01-T03 do smoke test (secao 2 e 2.2): autenticar, localizar workspace, ler KPIs.
// BLOQUEIO HONESTO (secao 2.2): sem ASSINAFY_API_KEY valida, este endpoint retorna erro
// classificado — nunca finge sucesso. So promova a conexao a "aprovada" apos rodar isto
// contra o sandbox real e revisar a evidencia retornada.

import { NextResponse } from 'next/server';
import { getSelf, listAccounts, getAccountStats } from '@/src/integrations/assinafy/accounts';
import { AssinafyError } from '@/src/integrations/assinafy/errors';
import { recordIntegrationRun } from '@/src/server/integration-runs';
import { logger, newCorrelationId } from '@/src/server/logger';

export const dynamic = 'force-dynamic';

export async function GET() {
  const correlationId = newCorrelationId();
  const startedAt = Date.now();

  try {
    const self = await getSelf(correlationId); // T01
    const accounts = await listAccounts(correlationId); // T02
    const firstAccount = accounts.data[0];

    const stats = firstAccount
      ? await getAccountStats(firstAccount.id, { granularity: 'monthly' }, correlationId) // T03
      : null;

    await recordIntegrationRun({
      operation: 'smoke_test',
      success: true,
      durationMs: Date.now() - startedAt,
      correlationId,
    });

    return NextResponse.json({
      ok: true,
      correlationId,
      evidence: {
        T01_self: { id: self.data.id, email_present: Boolean(self.data.email) },
        T02_accounts: accounts.data.map((account) => ({ id: account.id, name: account.name })),
        T03_stats_sample: stats ? stats.data.slice(0, 3) : null,
      },
      note: 'Evidencia sanitizada. Guarde este JSON em evidence/ para o runbook (nao versionar dados reais).',
    });
  } catch (error) {
    logger.error('Smoke test Assinafy falhou', { correlation_id: correlationId, error: String(error) });
    await recordIntegrationRun({
      operation: 'smoke_test',
      success: false,
      durationMs: Date.now() - startedAt,
      correlationId,
      httpStatus: error instanceof AssinafyError ? error.status : null,
      errorCode: error instanceof AssinafyError ? error.kind : 'unknown',
    });

    if (error instanceof AssinafyError) {
      return NextResponse.json(
        {
          ok: false,
          correlationId,
          kind: error.kind,
          status: error.status,
          message: error.message,
          bloqueio_honesto:
            'Conexao NAO pode ser declarada aprovada. Verifique ASSINAFY_API_KEY/ASSINAFY_BASE_URL em .env.local.',
        },
        { status: 502 },
      );
    }

    return NextResponse.json(
      { ok: false, correlationId, message: error instanceof Error ? error.message : 'Erro desconhecido' },
      { status: 500 },
    );
  }
}
