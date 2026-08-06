import { describe, expect, it } from 'vitest';
import { mapProviderStatus, decideTransition } from '@/src/integrations/assinafy/mapper';

describe('mapProviderStatus (secao 3.2)', () => {
  it.each([
    ['uploading', 'PROCESSANDO'],
    ['uploaded', 'PROCESSANDO'],
    ['metadata_processing', 'PROCESSANDO'],
    ['metadata_ready', 'PRONTO_PARA_ENVIO'],
    ['pending_signature', 'AGUARDANDO_ASSINATURA'],
    ['certificating', 'CERTIFICANDO'],
    ['certificated', 'CONCLUIDO'],
    ['expired', 'VENCIDO'],
    ['rejected_by_signer', 'RECUSADO'],
    ['rejected_by_user', 'CANCELADO'],
    ['failed', 'ERRO'],
  ])('mapeia %s para %s', (provider, expected) => {
    expect(mapProviderStatus(provider)).toBe(expected);
  });

  it('mapeia status desconhecido para ERRO em vez de lancar', () => {
    expect(mapProviderStatus('algo_novo_da_api')).toBe('ERRO');
  });
});

describe('decideTransition (secao 6.2)', () => {
  it('nunca regride CONCLUIDO para AGUARDANDO_ASSINATURA por evento atrasado', () => {
    const decision = decideTransition('CONCLUIDO', 'AGUARDANDO_ASSINATURA', 'webhook');
    expect(decision.apply).toBe(false);
  });

  it('permite permanecer em CONCLUIDO ao receber o mesmo status de novo (idempotente)', () => {
    const decision = decideTransition('CONCLUIDO', 'CONCLUIDO', 'reconciliation');
    expect(decision.apply).toBe(true);
  });

  it('bloqueia reabertura de estados terminais (VENCIDO, RECUSADO, CANCELADO) por evento automatico', () => {
    expect(decideTransition('VENCIDO', 'AGUARDANDO_ASSINATURA', 'webhook').apply).toBe(false);
    expect(decideTransition('RECUSADO', 'CONCLUIDO', 'reconciliation').apply).toBe(false);
    expect(decideTransition('CANCELADO', 'PROCESSANDO', 'webhook').apply).toBe(false);
  });

  it('permite avanco normal entre estados nao terminais', () => {
    expect(decideTransition('PROCESSANDO', 'PRONTO_PARA_ENVIO', 'webhook').apply).toBe(true);
    expect(decideTransition('AGUARDANDO_ASSINATURA', 'CERTIFICANDO', 'webhook').apply).toBe(true);
    expect(decideTransition('CERTIFICANDO', 'CONCLUIDO', 'reconciliation').apply).toBe(true);
  });
});
