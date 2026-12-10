-- ============================================================================
-- Fase 1 — Migração 2/3: Privilégios Explícitos (GRANT/REVOKE) e Políticas RLS
-- ============================================================================
-- Contexto crítico do projeto Supabase:
-- A concessão automática de privilégios à Data API está DESATIVADA.
-- Portanto:
-- 1. Revogamos explicitamente qualquer acesso de PUBLIC e do papel anon.
-- 2. Concedemos apenas SELECT, INSERT e UPDATE exclusivamente a authenticated
--    (exclusões no app são lógicas via deleted_at; DELETE físico só ocorre via
--    CASCADE na exclusão de conta do servidor na Fase 9).
-- 3. Ativamos RLS em todas as tabelas e usamos "(select auth.uid())" para que
--    o otimizador do PostgreSQL avalie o UID uma única vez por query (initPlan).
-- ============================================================================

begin;

-- ----------------------------------------------------------------------------
-- 1. Revogação explícita (anon e PUBLIC nunca têm acesso) e GRANT mínimo
-- ----------------------------------------------------------------------------

revoke all on table public.profiles from public, anon;
revoke all on table public.folders from public, anon;
revoke all on table public.images from public, anon;
revoke all on table public.annotations from public, anon;

grant usage on schema public to authenticated;

grant select, insert, update on table public.profiles to authenticated;
grant select, insert, update on table public.folders to authenticated;
grant select, insert, update on table public.images to authenticated;
grant select, insert, update on table public.annotations to authenticated;

-- ----------------------------------------------------------------------------
-- 2. Habilitação explícita de Row Level Security (RLS)
-- ----------------------------------------------------------------------------

alter table public.profiles enable row level security;
alter table public.folders enable row level security;
alter table public.images enable row level security;
alter table public.annotations enable row level security;

-- ----------------------------------------------------------------------------
-- 3. Políticas RLS — public.profiles (id = auth.uid())
-- ----------------------------------------------------------------------------

drop policy if exists profiles_select_own on public.profiles;
create policy profiles_select_own
  on public.profiles
  for select
  to authenticated
  using (id = (select auth.uid()));

drop policy if exists profiles_insert_own on public.profiles;
create policy profiles_insert_own
  on public.profiles
  for insert
  to authenticated
  with check (id = (select auth.uid()));

drop policy if exists profiles_update_own on public.profiles;
create policy profiles_update_own
  on public.profiles
  for update
  to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- ----------------------------------------------------------------------------
-- 4. Políticas RLS — public.folders (owner_id = auth.uid())
-- ----------------------------------------------------------------------------

drop policy if exists folders_select_own on public.folders;
create policy folders_select_own
  on public.folders
  for select
  to authenticated
  using (owner_id = (select auth.uid()));

drop policy if exists folders_insert_own on public.folders;
create policy folders_insert_own
  on public.folders
  for insert
  to authenticated
  with check (owner_id = (select auth.uid()));

drop policy if exists folders_update_own on public.folders;
create policy folders_update_own
  on public.folders
  for update
  to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

-- ----------------------------------------------------------------------------
-- 5. Políticas RLS — public.images (owner_id = auth.uid())
-- ----------------------------------------------------------------------------

drop policy if exists images_select_own on public.images;
create policy images_select_own
  on public.images
  for select
  to authenticated
  using (owner_id = (select auth.uid()));

drop policy if exists images_insert_own on public.images;
create policy images_insert_own
  on public.images
  for insert
  to authenticated
  with check (owner_id = (select auth.uid()));

drop policy if exists images_update_own on public.images;
create policy images_update_own
  on public.images
  for update
  to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

-- ----------------------------------------------------------------------------
-- 6. Políticas RLS — public.annotations (owner_id = auth.uid())
-- ----------------------------------------------------------------------------

drop policy if exists annotations_select_own on public.annotations;
create policy annotations_select_own
  on public.annotations
  for select
  to authenticated
  using (owner_id = (select auth.uid()));

drop policy if exists annotations_insert_own on public.annotations;
create policy annotations_insert_own
  on public.annotations
  for insert
  to authenticated
  with check (owner_id = (select auth.uid()));

drop policy if exists annotations_update_own on public.annotations;
create policy annotations_update_own
  on public.annotations
  for update
  to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

commit;
