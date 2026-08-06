-- 0003_rls_policies.sql
-- RLS por empresa/filial (secao 9, AC12) e perfis (secao 8.2).
-- Perfis esperados em auth.jwt() -> app_metadata:
--   role: 'admin_rh' | 'gestor_rh' | 'gestor_unidade' | 'colaborador' | 'auditoria'
--   company_id: uuid da empresa do usuario
--   branch_ids: uuid[] das filiais autorizadas (gestor_unidade)
--   employee_id: uuid do colaborador (perfil colaborador)
-- O service role (backend da integracao Assinafy) usa a service_role key do Supabase,
-- que ignora RLS por padrao — por isso nunca deve ser exposta ao cliente (secao 9).

create or replace function auth_role()
returns text
language sql stable
as $$
  select coalesce(auth.jwt() -> 'app_metadata' ->> 'role', 'colaborador');
$$;

create or replace function auth_company_id()
returns uuid
language sql stable
as $$
  select nullif(auth.jwt() -> 'app_metadata' ->> 'company_id', '')::uuid;
$$;

create or replace function auth_branch_ids()
returns uuid[]
language sql stable
as $$
  select coalesce(
    array(select jsonb_array_elements_text(auth.jwt() -> 'app_metadata' -> 'branch_ids'))::uuid[],
    '{}'::uuid[]
  );
$$;

create or replace function auth_employee_id()
returns uuid
language sql stable
as $$
  select nullif(auth.jwt() -> 'app_metadata' ->> 'employee_id', '')::uuid;
$$;

create or replace function can_access_branch(target_company_id uuid, target_branch_id uuid)
returns boolean
language sql stable
as $$
  select case auth_role()
    when 'admin_rh' then true
    when 'auditoria' then true
    when 'gestor_rh' then target_company_id = auth_company_id()
    when 'gestor_unidade' then target_company_id = auth_company_id() and target_branch_id = any (auth_branch_ids())
    else false
  end;
$$;

alter table core_companies enable row level security;
alter table core_branches enable row level security;
alter table core_employees enable row level security;
alter table rh_document_types enable row level security;
alter table rh_employee_documents enable row level security;
alter table rh_signature_processes enable row level security;
alter table rh_signature_events enable row level security;
alter table rh_document_files enable row level security;
alter table rh_provider_signers enable row level security;
alter table rh_integration_runs enable row level security;

-- core_companies / core_branches: leitura para qualquer perfil autenticado dentro do escopo
create policy core_companies_select on core_companies
  for select using (id = auth_company_id() or auth_role() in ('admin_rh', 'auditoria'));

create policy core_branches_select on core_branches
  for select using (can_access_branch(company_id, id) or id = any (auth_branch_ids()));

-- core_employees: colaborador ve apenas o proprio registro; gestores veem o escopo
create policy core_employees_select on core_employees
  for select using (
    can_access_branch(company_id, branch_id) or id = auth_employee_id()
  );

-- rh_document_types: catalogo de leitura ampla, escrita restrita a admin_rh
create policy rh_document_types_select on rh_document_types
  for select using (true);

create policy rh_document_types_write on rh_document_types
  for all using (auth_role() = 'admin_rh') with check (auth_role() = 'admin_rh');

-- rh_employee_documents: nucleo do isolamento por empresa/filial (AC12)
create policy rh_employee_documents_select on rh_employee_documents
  for select using (
    can_access_branch(company_id, branch_id)
    or employee_id = auth_employee_id()
  );

create policy rh_employee_documents_insert on rh_employee_documents
  for insert with check (
    auth_role() in ('admin_rh', 'gestor_rh', 'gestor_unidade')
    and can_access_branch(company_id, branch_id)
  );

create policy rh_employee_documents_update on rh_employee_documents
  for update using (
    auth_role() in ('admin_rh', 'gestor_rh', 'gestor_unidade')
    and can_access_branch(company_id, branch_id)
  );

-- rh_signature_processes / eventos / arquivos / signatarios: seguem o escopo do documento pai
create policy rh_signature_processes_select on rh_signature_processes
  for select using (
    exists (
      select 1 from rh_employee_documents d
      where d.id = rh_signature_processes.employee_document_id
        and (can_access_branch(d.company_id, d.branch_id) or d.employee_id = auth_employee_id())
    )
  );

create policy rh_signature_processes_write on rh_signature_processes
  for all using (
    exists (
      select 1 from rh_employee_documents d
      where d.id = rh_signature_processes.employee_document_id
        and auth_role() in ('admin_rh', 'gestor_rh', 'gestor_unidade')
        and can_access_branch(d.company_id, d.branch_id)
    )
  )
  with check (
    exists (
      select 1 from rh_employee_documents d
      where d.id = rh_signature_processes.employee_document_id
        and auth_role() in ('admin_rh', 'gestor_rh', 'gestor_unidade')
        and can_access_branch(d.company_id, d.branch_id)
    )
  );

create policy rh_signature_events_select on rh_signature_events
  for select using (
    exists (
      select 1 from rh_signature_processes p
      join rh_employee_documents d on d.id = p.employee_document_id
      where p.id = rh_signature_events.process_id
        and (can_access_branch(d.company_id, d.branch_id) or d.employee_id = auth_employee_id())
    )
  );

create policy rh_document_files_select on rh_document_files
  for select using (
    exists (
      select 1 from rh_employee_documents d
      where d.id = rh_document_files.employee_document_id
        and (can_access_branch(d.company_id, d.branch_id) or d.employee_id = auth_employee_id())
    )
  );

create policy rh_provider_signers_select on rh_provider_signers
  for select using (
    exists (
      select 1 from core_employees e
      where e.id = rh_provider_signers.employee_id
        and (can_access_branch(e.company_id, e.branch_id) or e.id = auth_employee_id())
    )
  );

-- rh_integration_runs: apenas administradores e auditoria (trilha tecnica, secao 9.2/8.2)
create policy rh_integration_runs_select on rh_integration_runs
  for select using (auth_role() in ('admin_rh', 'auditoria'));

comment on function can_access_branch is
  'Regra central de RLS: admin_rh e auditoria enxergam tudo; gestor_rh enxerga a propria empresa; gestor_unidade so as filiais autorizadas; colaborador nao passa por esta funcao (usa auth_employee_id diretamente).';
