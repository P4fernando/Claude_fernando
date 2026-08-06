// self, accounts, stats (T01, T02, T03 / secao 2 e 7.4).

import { assinafyRequest } from './client';
import type { AssinafyAccount, AssinafyStatsPeriod, AssinafyUser } from './types';

/** T01 - GET /v1/users/self. Health check autenticado. */
export async function getSelf(correlationId?: string) {
  return assinafyRequest<AssinafyUser>('/v1/users/self', { correlationId });
}

/** T02 - GET /v1/accounts. Descobrir/validar workspace; accountId deve ser persistido. */
export async function listAccounts(correlationId?: string) {
  return assinafyRequest<AssinafyAccount[]>('/v1/accounts', { correlationId });
}

export type StatsGranularity = 'monthly' | 'daily';

/** T03 - GET /v1/accounts/{id}/stats. Serie mensal (12 meses) ou diaria de um mes. */
export async function getAccountStats(
  accountId: string,
  params: { granularity?: StatsGranularity; month?: string } = {},
  correlationId?: string,
) {
  const search = new URLSearchParams();
  if (params.granularity) search.set('granularity', params.granularity);
  if (params.month) search.set('month', params.month);
  const query = search.toString();
  return assinafyRequest<AssinafyStatsPeriod[]>(
    `/v1/accounts/${accountId}/stats${query ? `?${query}` : ''}`,
    { correlationId },
  );
}
