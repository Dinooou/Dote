-- ============================================================================
-- Script de Verificação Pós-Migração (Somente Leitura) — Fase 1
-- ============================================================================
-- Cole e execute este script no SQL Editor do Supabase APÓS aplicar as 3
-- migrações de supabase/migrations/ para confirmar que todas as tabelas,
-- RLS, privilégios (zero acesso para anon), triggers e bucket privado
-- estão configurados exatamente como especificado.
-- ============================================================================

select
  check_name as verificacao,
  case when passed then 'OK' else 'FALHOU' end as status,
  details as detalhes
from (
  -- 1. Existência das 4 tabelas com RLS habilitado
  select
    '1. Tabelas com RLS habilitado (esperado: 4)' as check_name,
    count(*) = 4 as passed,
    'Encontradas com RLS ativo: ' || count(*)::text || '/4' as details
  from pg_tables
  where schemaname = 'public'
    and tablename in ('profiles', 'folders', 'images', 'annotations')
    and rowsecurity = true

  union all

  -- 2. Garantia de ZERO privilégios para o papel anon nas 4 tabelas
  select
    '2. Papel anon sem nenhum privilégio (esperado: 0)' as check_name,
    count(*) = 0 as passed,
    'Privilégios concedidos a anon: ' || count(*)::text as details
  from information_schema.role_table_grants
  where table_schema = 'public'
    and table_name in ('profiles', 'folders', 'images', 'annotations')
    and grantee = 'anon'

  union all

  -- 3. Papel authenticated com SELECT, INSERT, UPDATE nas 4 tabelas (4 x 3 = 12) e sem DELETE
  select
    '3. Privilégios de authenticated (SELECT, INSERT, UPDATE nas 4 tabelas = 12, DELETE = 0)' as check_name,
    count(*) filter (where privilege_type in ('SELECT', 'INSERT', 'UPDATE')) = 12
      and count(*) filter (where privilege_type = 'DELETE') = 0 as passed,
    'SELECT/INSERT/UPDATE: '
      || (count(*) filter (where privilege_type in ('SELECT', 'INSERT', 'UPDATE')))::text
      || ' | DELETE: '
      || (count(*) filter (where privilege_type = 'DELETE'))::text as details
  from information_schema.role_table_grants
  where table_schema = 'public'
    and table_name in ('profiles', 'folders', 'images', 'annotations')
    and grantee = 'authenticated'

  union all

  -- 4. Políticas RLS nas tabelas de domínio (4 tabelas x 3 operações = 12 políticas)
  select
    '4. Políticas RLS nas tabelas públicas (esperado: 12)' as check_name,
    count(*) = 12 as passed,
    'Políticas encontradas: ' || count(*)::text || '/12' as details
  from pg_policies
  where schemaname = 'public'
    and tablename in ('profiles', 'folders', 'images', 'annotations')

  union all

  -- 5. Bucket privado "images" criado com public = false
  select
    '5. Bucket "images" existe e é privado (public = false)' as check_name,
    count(*) = 1 as passed,
    case
      when count(*) = 1 then 'Bucket "images" configurado com public = false'
      else 'Bucket "images" ausente ou marcado como público!'
    end as details
  from storage.buckets
  where id = 'images'
    and public = false

  union all

  -- 6. Políticas RLS do bucket "images" em storage.objects (esperado: 4)
  select
    '6. Políticas RLS do Storage para bucket "images" (esperado: 4)' as check_name,
    count(*) = 4 as passed,
    'Políticas storage_images_* encontradas: ' || count(*)::text || '/4' as details
  from pg_policies
  where schemaname = 'storage'
    and tablename = 'objects'
    and policyname in (
      'storage_images_select_own',
      'storage_images_insert_own',
      'storage_images_update_own',
      'storage_images_delete_own'
    )

  union all

  -- 7. Trigger de criação automática de perfil em auth.users
  select
    '7. Trigger on_auth_user_created ativa em auth.users' as check_name,
    count(*) = 1 as passed,
    'Triggers encontradas: ' || count(*)::text || '/1' as details
  from pg_trigger as t
  join pg_class as c on c.oid = t.tgrelid
  join pg_namespace as n on n.oid = c.relnamespace
  where n.nspname = 'auth'
    and c.relname = 'users'
    and t.tgname = 'on_auth_user_created'
    and not t.tgisinternal
) as checks;
