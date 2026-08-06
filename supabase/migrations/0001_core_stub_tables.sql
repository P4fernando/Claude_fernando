-- 0001_core_stub_tables.sql
-- Tabelas minimas de apoio (empresa/filial/colaborador) para o MVP funcionar de forma
-- independente. Em producao, o Posto360 ja possui essas entidades no nucleo do sistema;
-- este modulo de RH/Documentacao deve apontar as FKs abaixo para as tabelas reais do
-- core existente em vez de manter esta copia. Mantidas minimas por LGPD (minimo dado
-- necessario).

create extension if not exists "pgcrypto";

create table if not exists core_companies (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  created_at timestamptz not null default now()
);

create table if not exists core_branches (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references core_companies (id) on delete cascade,
  code text not null,
  name text not null,
  created_at timestamptz not null default now(),
  unique (company_id, code)
);

create table if not exists core_employees (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references core_companies (id) on delete cascade,
  branch_id uuid not null references core_branches (id) on delete restrict,
  full_name text not null,
  email text,
  phone text,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create index if not exists idx_core_branches_company on core_branches (company_id);
create index if not exists idx_core_employees_company_branch on core_employees (company_id, branch_id);
