-- 0002_rh_documentation_schema.sql
-- Modelo de dados minimo do MVP de Documentacao de RH (secao 4 da especificacao).
-- Regra de ouro: IDs internos do Posto360 sao UUID; IDs da Assinafy sao guardados como
-- texto solto (external_*). O ID da Assinafy nunca e chave primaria de negocio aqui.

create type rh_signature_provider as enum ('assinafy');

create type rh_document_status as enum (
  'PROCESSANDO',
  'PRONTO_PARA_ENVIO',
  'AGUARDANDO_ASSINATURA',
  'CERTIFICANDO',
  'CONCLUIDO',
  'VENCIDO',
  'RECUSADO',
  'CANCELADO',
  'ERRO'
);

create type rh_file_kind as enum ('original', 'certificated', 'bundle');

create type rh_event_source as enum ('webhook', 'reconciliation', 'manual');

-- 4. rh_document_types ---------------------------------------------------------------
create table rh_document_types (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  category text not null,
  requires_signature boolean not null default true,
  validity_days integer,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

-- 4. rh_employee_documents -----------------------------------------------------------
create table rh_employee_documents (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references core_companies (id),
  branch_id uuid not null references core_branches (id),
  employee_id uuid not null references core_employees (id),
  document_type_id uuid not null references rh_document_types (id),
  title text not null,
  issue_date date,
  expires_at date,
  status rh_document_status not null default 'PROCESSANDO',
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index idx_rh_employee_documents_company_branch on rh_employee_documents (company_id, branch_id);
create index idx_rh_employee_documents_employee on rh_employee_documents (employee_id);
create index idx_rh_employee_documents_status on rh_employee_documents (status);
create index idx_rh_employee_documents_expires_at on rh_employee_documents (expires_at);

-- 4. rh_signature_processes -----------------------------------------------------------
-- Nenhum processo ativo duplicado para o mesmo documento interno (regra de idempotencia,
-- secao 4.2), exceto quando explicitamente uma nova versao for criada (cancelled_at nao nulo
-- libera o slot).
create table rh_signature_processes (
  id uuid primary key default gen_random_uuid(),
  employee_document_id uuid not null references rh_employee_documents (id) on delete cascade,
  provider rh_signature_provider not null default 'assinafy',
  external_document_id text,
  external_assignment_id text,
  external_signer_id text,
  provider_status text,
  normalized_status rh_document_status not null default 'PROCESSANDO',
  sent_at timestamptz,
  completed_at timestamptz,
  last_sync_at timestamptz,
  idempotency_key text not null,
  error_code text,
  error_message text,
  superseded_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (idempotency_key)
);

create index idx_rh_signature_processes_document on rh_signature_processes (employee_document_id);
create index idx_rh_signature_processes_external_document on rh_signature_processes (external_document_id);
create index idx_rh_signature_processes_status on rh_signature_processes (normalized_status);
create index idx_rh_signature_processes_last_sync on rh_signature_processes (last_sync_at);

-- Garante no maximo um processo ATIVO (nao superseded) por documento interno.
create unique index uniq_active_process_per_document
  on rh_signature_processes (employee_document_id)
  where superseded_at is null;

-- 4. rh_signature_events ---------------------------------------------------------------
-- Deduplicacao: unico por (process_id, provider_event_id); quando provider_event_id nao
-- vier, o backend deve calcular um hash de payload+tipo+data e usar como provider_event_id.
create table rh_signature_events (
  id uuid primary key default gen_random_uuid(),
  process_id uuid not null references rh_signature_processes (id) on delete cascade,
  provider_event_id text not null,
  event_type text not null,
  payload_json jsonb not null,
  occurred_at timestamptz,
  received_at timestamptz not null default now(),
  source rh_event_source not null default 'webhook',
  unique (process_id, provider_event_id)
);

create index idx_rh_signature_events_process on rh_signature_events (process_id);
create index idx_rh_signature_events_received_at on rh_signature_events (received_at);

-- 4. rh_document_files ------------------------------------------------------------------
create table rh_document_files (
  id uuid primary key default gen_random_uuid(),
  employee_document_id uuid not null references rh_employee_documents (id) on delete cascade,
  kind rh_file_kind not null,
  storage_path text not null,
  mime_type text not null default 'application/pdf',
  size_bytes bigint,
  sha256 text,
  provider_artifact text,
  created_at timestamptz not null default now(),
  unique (employee_document_id, kind)
);

create index idx_rh_document_files_document on rh_document_files (employee_document_id);

-- 4. rh_provider_signers -----------------------------------------------------------------
create table rh_provider_signers (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references core_employees (id) on delete cascade,
  provider rh_signature_provider not null default 'assinafy',
  external_signer_id text not null,
  email_snapshot text,
  phone_snapshot text,
  synced_at timestamptz not null default now(),
  unique (employee_id, provider)
);

create index idx_rh_provider_signers_external on rh_provider_signers (provider, external_signer_id);

-- 4. rh_integration_runs -----------------------------------------------------------------
-- Observabilidade minima (secao 9.2): sucesso por operacao, latencia, erros por codigo.
create table rh_integration_runs (
  id uuid primary key default gen_random_uuid(),
  operation text not null,
  entity_id uuid,
  request_id text,
  http_status integer,
  duration_ms integer,
  attempt integer not null default 1,
  success boolean not null,
  correlation_id text,
  error_code text,
  created_at timestamptz not null default now()
);

create index idx_rh_integration_runs_operation on rh_integration_runs (operation, created_at desc);
create index idx_rh_integration_runs_entity on rh_integration_runs (entity_id);
create index idx_rh_integration_runs_success on rh_integration_runs (success, created_at desc);

-- updated_at helpers ----------------------------------------------------------------------
create or replace function set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger trg_rh_employee_documents_updated_at
  before update on rh_employee_documents
  for each row execute function set_updated_at();

create trigger trg_rh_signature_processes_updated_at
  before update on rh_signature_processes
  for each row execute function set_updated_at();
