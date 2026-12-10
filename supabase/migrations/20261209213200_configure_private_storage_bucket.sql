-- ============================================================================
-- Fase 1 — Migração 3/3: Bucket Privado "images" e Políticas de Storage
-- ============================================================================
-- Regras aplicadas:
-- 1. Bucket "images" estritamente PRIVADO (public = false).
-- 2. Caminhos permitidos: {owner_id}/{image_id}.ext e {owner_id}/{image_id}_thumb.ext.
-- 3. Somente usuários autenticados (role authenticated) acessam objetos cujo
--    primeiro segmento de pasta coincide com (select auth.uid())::text.
-- 4. Inclui permissão DELETE apenas dentro da própria pasta do usuário no
--    Storage para limpar os binários após exclusão confirmada (preservando o
--    limite gratuito de 1 GB — RNF03 / ADR 0004).
-- ============================================================================

begin;

-- 1. Cria ou atualiza de forma idempotente o bucket privado "images"
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'images',
  'images',
  false,
  10485760, -- Teto de segurança de 10 MB por arquivo (o app comprime para ~300-500 KB)
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- 2. Políticas RLS em storage.objects restritas à pasta "{auth.uid()}/..."

drop policy if exists storage_images_select_own on storage.objects;
create policy storage_images_select_own
  on storage.objects
  for select
  to authenticated
  using (
    bucket_id = 'images'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists storage_images_insert_own on storage.objects;
create policy storage_images_insert_own
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'images'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists storage_images_update_own on storage.objects;
create policy storage_images_update_own
  on storage.objects
  for update
  to authenticated
  using (
    bucket_id = 'images'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  )
  with check (
    bucket_id = 'images'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists storage_images_delete_own on storage.objects;
create policy storage_images_delete_own
  on storage.objects
  for delete
  to authenticated
  using (
    bucket_id = 'images'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

commit;
