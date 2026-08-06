// Gestao por excecao (secao 8.1): cores tem significado, nao decoracao.
//   Vermelho: recusado, vencido, erro ou documento obrigatorio ausente.
//   Ambar: assinatura atrasada, validade proxima ou sincronizacao degradada.
//   Verde: certificado e arquivado.
//   Cinza: processando, sem acao disponivel.

const STATUS_STYLES: Record<string, { label: string; className: string }> = {
  PROCESSANDO: { label: 'Processando', className: 'bg-slate-100 text-slate-600' },
  PRONTO_PARA_ENVIO: { label: 'Pronto para envio', className: 'bg-slate-100 text-slate-600' },
  AGUARDANDO_ASSINATURA: { label: 'Aguardando assinatura', className: 'bg-amber-100 text-amber-800' },
  CERTIFICANDO: { label: 'Certificando', className: 'bg-slate-100 text-slate-600' },
  CONCLUIDO: { label: 'Concluido', className: 'bg-emerald-100 text-emerald-800' },
  VENCIDO: { label: 'Vencido', className: 'bg-red-100 text-red-800' },
  RECUSADO: { label: 'Recusado', className: 'bg-red-100 text-red-800' },
  CANCELADO: { label: 'Cancelado', className: 'bg-slate-100 text-slate-600' },
  ERRO: { label: 'Erro', className: 'bg-red-100 text-red-800' },
};

export function StatusBadge({ status }: { status: string }) {
  const style = STATUS_STYLES[status] ?? { label: status, className: 'bg-slate-100 text-slate-600' };
  return (
    <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${style.className}`}>
      {style.label}
    </span>
  );
}
