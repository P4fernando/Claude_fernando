// DTOs minimos usados pelo Posto360 (secao 10.1: "types.ts - DTOs usados; nao copiar
// OpenAPI inteiro"). Ampliar apenas quando um novo campo for de fato consumido.

export type AssinafyEnvelope<T> = {
  status: number;
  message: string;
  data: T;
};

export type AssinafyPaginatedEnvelope<T> = AssinafyEnvelope<T[]> & {
  meta?: {
    page?: number;
    per_page?: number;
    total?: number;
    total_pages?: number;
  };
};

export type AssinafyUser = {
  id: string;
  name: string;
  email: string;
};

export type AssinafyAccount = {
  id: string;
  name: string;
};

export type AssinafyStatsPeriod = {
  period: string; // ex.: "2026-08" ou "2026-08-06"
  documents_uploaded: number;
  documents_sent: number;
  documents_certified: number;
  signature_requests: number;
  signature_requests_email: number;
  signature_requests_whatsapp: number;
  signature_requests_viewed: number;
  signature_requests_completed: number;
};

export type AssinafySigner = {
  id: string;
  full_name?: string;
  email?: string;
  phone?: string;
};

export type AssinafyDocumentStatus =
  | 'uploading'
  | 'uploaded'
  | 'metadata_processing'
  | 'metadata_ready'
  | 'pending_signature'
  | 'certificating'
  | 'certificated'
  | 'expired'
  | 'rejected_by_signer'
  | 'rejected_by_user'
  | 'failed';

export type AssinafyDocument = {
  id: string;
  status: AssinafyDocumentStatus;
  name?: string;
  created_at?: string;
  updated_at?: string;
  artifacts?: Partial<Record<'original' | 'certificated' | 'bundle', { available: boolean }>>;
};

export type AssinafyAssignmentMethod = 'virtual' | 'collect';

export type AssinafyAssignmentSignerInput = {
  id: string;
  verification_method: 'Email';
  notification_methods: Array<'Email'>;
  step: number;
};

export type CreateAssignmentInput = {
  method: AssinafyAssignmentMethod;
  signers: AssinafyAssignmentSignerInput[];
  message?: string;
  expires_at?: string;
};

export type AssinafyAssignment = {
  id: string;
  document_id: string;
  method: AssinafyAssignmentMethod;
  status: string;
  created_at?: string;
};

export type AssinafyArtifactKind = 'original' | 'certificated' | 'bundle';

export type AssinafyActivity = {
  id: string;
  type: string;
  occurred_at: string;
  metadata?: Record<string, unknown>;
};

export type AssinafyWebhookEventType = {
  code: string;
  description?: string;
};

export type AssinafyWebhookEvent = {
  id?: string;
  event: string;
  document_id?: string;
  assignment_id?: string;
  occurred_at?: string;
  decline_reason?: string;
  data?: Record<string, unknown>;
};
