// create/resend/reset de assignments (T06 / secao 5.2).
// MVP usa method=virtual (verificacao por e-mail). O modo collect (campos posicionados
// por pagina) fica fora do MVP inicial (secao 1.1).

import { assinafyRequest } from './client';
import type { AssinafyAssignment, CreateAssignmentInput } from './types';

export type CreateVirtualAssignmentInput = {
  documentId: string;
  signerId: string;
  message: string;
  expiresAt?: string;
};

/** T06 - POST /v1/documents/{id}/assignments com method=virtual e signer unico (MVP). */
export async function createVirtualAssignment(input: CreateVirtualAssignmentInput, correlationId?: string) {
  const payload: CreateAssignmentInput = {
    method: 'virtual',
    signers: [
      {
        id: input.signerId,
        verification_method: 'Email',
        notification_methods: ['Email'],
        step: 1,
      },
    ],
    message: input.message,
    ...(input.expiresAt ? { expires_at: input.expiresAt } : {}),
  };

  return assinafyRequest<AssinafyAssignment>(`/v1/documents/${input.documentId}/assignments`, {
    method: 'POST',
    body: JSON.stringify(payload),
    correlationId,
  });
}

/** P2 (pos-MVP) - reenvio de notificacao. Mantido aqui para nao reimplementar o contrato depois. */
export async function resendAssignment(assignmentId: string, correlationId?: string) {
  return assinafyRequest<AssinafyAssignment>(`/v1/assignments/${assignmentId}/resend`, {
    method: 'POST',
    correlationId,
  });
}
