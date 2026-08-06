// status Assinafy -> Posto360 (secao 3.2) + regras de transicao (secao 6.2).

import type { AssinafyDocumentStatus } from './types';

export type NormalizedStatus =
  | 'PROCESSANDO'
  | 'PRONTO_PARA_ENVIO'
  | 'AGUARDANDO_ASSINATURA'
  | 'CERTIFICANDO'
  | 'CONCLUIDO'
  | 'VENCIDO'
  | 'RECUSADO'
  | 'CANCELADO'
  | 'ERRO';

const PROVIDER_TO_NORMALIZED: Record<AssinafyDocumentStatus, NormalizedStatus> = {
  uploading: 'PROCESSANDO',
  uploaded: 'PROCESSANDO',
  metadata_processing: 'PROCESSANDO',
  metadata_ready: 'PRONTO_PARA_ENVIO',
  pending_signature: 'AGUARDANDO_ASSINATURA',
  certificating: 'CERTIFICANDO',
  certificated: 'CONCLUIDO',
  expired: 'VENCIDO',
  rejected_by_signer: 'RECUSADO',
  rejected_by_user: 'CANCELADO',
  failed: 'ERRO',
};

/** Mapeia o status bruto da Assinafy para o vocabulario interno do Posto360. */
export function mapProviderStatus(providerStatus: string): NormalizedStatus {
  const mapped = PROVIDER_TO_NORMALIZED[providerStatus as AssinafyDocumentStatus];
  return mapped ?? 'ERRO';
}

// Ordem de "avanco" usada apenas para impedir regressao de CONCLUIDO (secao 6.2).
// Nao e uma maquina de estados completa: RECUSADO/CANCELADO/VENCIDO/ERRO sao terminais
// por natureza do evento, nao por posicao numerica.
const TERMINAL_STATUSES: ReadonlySet<NormalizedStatus> = new Set([
  'CONCLUIDO',
  'VENCIDO',
  'RECUSADO',
  'CANCELADO',
]);

export type StatusTransitionSource = 'webhook' | 'reconciliation' | 'manual';

export type TransitionDecision =
  | { apply: true }
  | { apply: false; reason: string };

/**
 * Decide se uma transicao de status pode ser aplicada. Regra de ouro (secao 6.2):
 * nunca regredir CONCLUIDO para AGUARDANDO_ASSINATURA por evento atrasado. Generalizamos
 * a regra: uma vez CONCLUIDO, nenhum evento nao-terminal pode reabrir o processo — apenas
 * uma acao manual explicita (nova versao do documento) o faria, fora deste mapper.
 */
export function decideTransition(
  current: NormalizedStatus,
  next: NormalizedStatus,
  _source: StatusTransitionSource,
): TransitionDecision {
  if (current === 'CONCLUIDO' && next !== 'CONCLUIDO') {
    return {
      apply: false,
      reason: 'Documento ja CONCLUIDO; evento atrasado ignorado para evitar regressao de estado.',
    };
  }
  if (TERMINAL_STATUSES.has(current) && current !== next) {
    return {
      apply: false,
      reason: `Documento em estado terminal (${current}); transicao para ${next} requer acao manual explicita.`,
    };
  }
  return { apply: true };
}
