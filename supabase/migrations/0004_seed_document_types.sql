-- 0004_seed_document_types.sql
-- Catalogo inicial de tipos documentais citados na especificacao (secao 4.1 e 12.1).
-- Slugs usados tambem como tag TIPO-{slug} na Assinafy.

insert into rh_document_types (name, category, requires_signature, validity_days, active)
values
  ('Contrato de trabalho', 'contrato', true, null, true),
  ('Advertencia disciplinar', 'advertencia', true, null, true),
  ('Termo de responsabilidade', 'termo', true, 365, true),
  ('Recibo de pagamento', 'recibo', false, null, true)
on conflict do nothing;
