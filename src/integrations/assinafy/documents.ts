// upload, get, activities, download (T05, T08, T09 / secao 5).

import { assinafyRequest } from './client';
import type { AssinafyActivity, AssinafyArtifactKind, AssinafyDocument } from './types';

const MAX_UPLOAD_BYTES = 25 * 1024 * 1024; // 25 MB (secao 2.1: limite de upload)

/** T05 - POST /v1/accounts/{id}/documents. Upload multipart/form-data do PDF. */
export async function uploadDocument(
  accountId: string,
  file: { buffer: Buffer; filename: string },
  correlationId?: string,
) {
  if (file.buffer.byteLength > MAX_UPLOAD_BYTES) {
    throw new Error(`PDF excede o limite de 25 MB (${file.buffer.byteLength} bytes recebidos).`);
  }
  const form = new FormData();
  form.append('file', new Blob([new Uint8Array(file.buffer)], { type: 'application/pdf' }), file.filename);

  return assinafyRequest<AssinafyDocument>(`/v1/accounts/${accountId}/documents`, {
    method: 'POST',
    body: form,
    correlationId,
  });
}

/** GET /v1/documents/{id}. Estado atual e artefatos disponiveis. */
export async function getDocument(documentId: string, correlationId?: string) {
  return assinafyRequest<AssinafyDocument>(`/v1/documents/${documentId}`, { correlationId });
}

/** T09 - GET /v1/documents/{id}/activities. Trilha tecnica normalizada. */
export async function getDocumentActivities(documentId: string, correlationId?: string) {
  return assinafyRequest<AssinafyActivity[]>(`/v1/documents/${documentId}/activities`, { correlationId });
}

/**
 * T08 - GET /v1/documents/{id}/download/{artifact}. Retorna o corpo bruto (PDF) — quem
 * chama e responsavel por calcular sha256 e persistir no storage privado (secao 3.1, AC08).
 */
export async function downloadDocumentArtifact(
  documentId: string,
  artifact: AssinafyArtifactKind,
  correlationId?: string,
): Promise<{ buffer: Buffer; contentType: string }> {
  const baseUrl = process.env.ASSINAFY_BASE_URL;
  const apiKey = process.env.ASSINAFY_API_KEY;
  if (!baseUrl || !apiKey) {
    throw new Error('ASSINAFY_BASE_URL/ASSINAFY_API_KEY nao configurados.');
  }

  const response = await fetch(`${baseUrl}/v1/documents/${documentId}/download/${artifact}`, {
    headers: {
      'X-Api-Key': apiKey,
      ...(correlationId ? { 'X-Correlation-Id': correlationId } : {}),
    },
  });

  if (!response.ok) {
    const body = await response.text();
    const { AssinafyError } = await import('./errors');
    throw new AssinafyError(response.status, response.headers.get('x-request-id'), body);
  }

  const arrayBuffer = await response.arrayBuffer();
  return {
    buffer: Buffer.from(arrayBuffer),
    contentType: response.headers.get('content-type') ?? 'application/pdf',
  };
}
