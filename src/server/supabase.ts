// Clientes Supabase do backend. O service-role client ignora RLS por definicao — por
// isso so pode ser instanciado em codigo de servidor (route handlers, workers), nunca
// exposto ao browser (secao 9 da especificacao).

import { createClient, type SupabaseClient } from '@supabase/supabase-js';

let serviceClient: SupabaseClient | null = null;

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Variavel de ambiente ${name} nao configurada.`);
  }
  return value;
}

/** Cliente com service role — usar apenas em route handlers/workers de backend. */
export function getServiceSupabase(): SupabaseClient {
  if (!serviceClient) {
    serviceClient = createClient(
      requireEnv('NEXT_PUBLIC_SUPABASE_URL'),
      requireEnv('SUPABASE_SERVICE_ROLE_KEY'),
      { auth: { persistSession: false, autoRefreshToken: false } },
    );
  }
  return serviceClient;
}

/** Cliente anon, respeitando RLS — usar quando o request carrega um JWT de usuario. */
export function getAnonSupabase(accessToken?: string): SupabaseClient {
  return createClient(requireEnv('NEXT_PUBLIC_SUPABASE_URL'), requireEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY'), {
    auth: { persistSession: false, autoRefreshToken: false },
    global: accessToken ? { headers: { Authorization: `Bearer ${accessToken}` } } : undefined,
  });
}
