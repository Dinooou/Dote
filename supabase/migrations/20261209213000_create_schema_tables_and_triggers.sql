-- ============================================================================
-- Fase 1 — Migração 1/3: Tabelas de Domínio, Índices e Triggers de Integridade
-- ============================================================================
-- Regras aplicadas:
-- 1. IDs UUID gerados no cliente (offline-first) para folders, images e annotations.
-- 2. profiles criado automaticamente via trigger em auth.users no cadastro.
-- 3. updated_at SEMPRE carimbado pelo relógio do servidor via trigger em
--    INSERT e UPDATE (nunca confia no relógio do aparelho).
-- 4. Exclusão lógica via deleted_at (NULL = registro ativo).
-- 5. Prevenção de ciclos em folders (WITH RECURSIVE) e garantia de mesmo owner_id
--    entre entidades relacionadas.
-- ============================================================================

begin;

-- ----------------------------------------------------------------------------
-- 1. Tabelas
-- ----------------------------------------------------------------------------

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null default ''
    constraint profiles_display_name_length check (pg_catalog.char_length(display_name) <= 120),
  created_at timestamptz not null default pg_catalog.now(),
  updated_at timestamptz not null default pg_catalog.now(),
  deleted_at timestamptz null
);

comment on table public.profiles is 'Perfil básico 1:1 de cada usuário autenticado, criado automaticamente por trigger no cadastro.';

create table if not exists public.folders (
  id uuid primary key,
  owner_id uuid not null references auth.users (id) on delete cascade,
  parent_id uuid null references public.folders (id) on delete cascade,
  name text not null
    constraint folders_name_not_blank check (pg_catalog.char_length(pg_catalog.btrim(name)) between 1 and 120),
  created_at timestamptz not null default pg_catalog.now(),
  updated_at timestamptz not null default pg_catalog.now(),
  deleted_at timestamptz null,
  constraint folders_no_self_parent check (parent_id is null or parent_id <> id)
);

comment on table public.folders is 'Pastas e subpastas hierárquicas de estudo do usuário (parent_id NULL indica pasta na raiz).';

create table if not exists public.images (
  id uuid primary key,
  owner_id uuid not null references auth.users (id) on delete cascade,
  folder_id uuid not null references public.folders (id) on delete cascade,
  name text not null
    constraint images_name_not_blank check (pg_catalog.char_length(pg_catalog.btrim(name)) between 1 and 200),
  storage_path text not null
    constraint images_storage_path_not_blank check (pg_catalog.char_length(pg_catalog.btrim(storage_path)) > 0),
  thumb_path text not null
    constraint images_thumb_path_not_blank check (pg_catalog.char_length(pg_catalog.btrim(thumb_path)) > 0),
  width integer not null
    constraint images_width_positive check (width > 0),
  height integer not null
    constraint images_height_positive check (height > 0),
  size_bytes integer not null
    constraint images_size_bytes_non_negative check (size_bytes >= 0),
  created_at timestamptz not null default pg_catalog.now(),
  updated_at timestamptz not null default pg_catalog.now(),
  deleted_at timestamptz null
);

comment on table public.images is 'Metadados das imagens de anotações armazenadas no bucket privado "images".';

create table if not exists public.annotations (
  id uuid primary key,
  owner_id uuid not null references auth.users (id) on delete cascade,
  image_id uuid not null references public.images (id) on delete cascade,
  strokes jsonb not null default '{"version": 1, "strokes": []}'::jsonb,
  created_at timestamptz not null default pg_catalog.now(),
  updated_at timestamptz not null default pg_catalog.now(),
  deleted_at timestamptz null,
  -- No MVP existe no máximo um documento de anotação por imagem.
  -- Nota: esta restrição UNIQUE já cria automaticamente o índice B-tree em (image_id).
  constraint annotations_image_id_unique unique (image_id),
  -- Garante envelope JSONB versionado {"version": 1, "strokes": [...]}
  constraint annotations_strokes_envelope_check check (
    pg_catalog.jsonb_typeof(strokes) = 'object'
    and (strokes ? 'version')
    and strokes -> 'version' = '1'::jsonb
    and (strokes ? 'strokes')
    and pg_catalog.jsonb_typeof(strokes -> 'strokes') = 'array'
  )
);

comment on table public.annotations is 'Traços vetoriais crus (em pixels da imagem base) desenhados sobre cada imagem.';

-- ----------------------------------------------------------------------------
-- 2. Índices para navegação, RLS e sincronização incremental por cursor
-- ----------------------------------------------------------------------------

create index if not exists idx_profiles_updated_at
  on public.profiles (updated_at);

create index if not exists idx_folders_owner_id
  on public.folders (owner_id);
create index if not exists idx_folders_parent_id
  on public.folders (parent_id);
create index if not exists idx_folders_updated_at
  on public.folders (updated_at);
create index if not exists idx_folders_owner_updated_at
  on public.folders (owner_id, updated_at);

create index if not exists idx_images_owner_id
  on public.images (owner_id);
create index if not exists idx_images_folder_id
  on public.images (folder_id);
create index if not exists idx_images_updated_at
  on public.images (updated_at);
create index if not exists idx_images_owner_updated_at
  on public.images (owner_id, updated_at);

create index if not exists idx_annotations_owner_id
  on public.annotations (owner_id);
-- image_id já possui índice B-tree único via constraint annotations_image_id_unique
create index if not exists idx_annotations_updated_at
  on public.annotations (updated_at);
create index if not exists idx_annotations_owner_updated_at
  on public.annotations (owner_id, updated_at);

-- ----------------------------------------------------------------------------
-- 3. Funções e Triggers de Carimbo Autoritativo de Tempo (updated_at)
-- ----------------------------------------------------------------------------

create or replace function public.set_profile_timestamps()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.created_at := coalesce(new.created_at, pg_catalog.now());
  else
    if new.id <> old.id then
      raise exception 'Não é permitido alterar o id de um perfil.'
        using errcode = '23514';
    end if;
    new.created_at := old.created_at;
  end if;

  -- Relógio do servidor é sempre a única fonte de verdade para updated_at
  new.updated_at := pg_catalog.now();
  return new;
end;
$$;

drop trigger if exists trg_profiles_set_timestamps on public.profiles;
create trigger trg_profiles_set_timestamps
  before insert or update on public.profiles
  for each row
  execute function public.set_profile_timestamps();

create or replace function public.set_owned_entity_timestamps()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.created_at := coalesce(new.created_at, pg_catalog.now());
  else
    if new.owner_id <> old.owner_id then
      raise exception 'Não é permitido transferir a propriedade (owner_id) de um registro.'
        using errcode = '42501';
    end if;
    new.created_at := old.created_at;
  end if;

  -- Sobrescreve qualquer valor enviado pelo cliente com o horário do servidor
  new.updated_at := pg_catalog.now();
  return new;
end;
$$;

drop trigger if exists trg_folders_set_timestamps on public.folders;
create trigger trg_folders_set_timestamps
  before insert or update on public.folders
  for each row
  execute function public.set_owned_entity_timestamps();

drop trigger if exists trg_images_set_timestamps on public.images;
create trigger trg_images_set_timestamps
  before insert or update on public.images
  for each row
  execute function public.set_owned_entity_timestamps();

drop trigger if exists trg_annotations_set_timestamps on public.annotations;
create trigger trg_annotations_set_timestamps
  before insert or update on public.annotations
  for each row
  execute function public.set_owned_entity_timestamps();

-- ----------------------------------------------------------------------------
-- 4. Integridade Hierárquica Anti-Ciclo e Validação de Mesmo Dono (owner_id)
-- ----------------------------------------------------------------------------

create or replace function public.check_folder_hierarchy()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_parent_owner uuid;
  v_cycle_found boolean;
begin
  if new.parent_id is null then
    return new;
  end if;

  if new.parent_id = new.id then
    raise exception 'Ciclo detectado: uma pasta não pode ser pai de si mesma.'
      using errcode = '23514';
  end if;

  select f.owner_id
    into v_parent_owner
    from public.folders as f
   where f.id = new.parent_id;

  if v_parent_owner is null then
    raise exception 'Pasta pai informada não existe.'
      using errcode = '23503';
  end if;

  if v_parent_owner <> new.owner_id then
    raise exception 'A pasta pai deve pertencer ao mesmo usuário (owner_id).'
      using errcode = '42501';
  end if;

  -- Em UPDATE (ou inserção fora de ordem durante sync), percorre os ancestrais
  -- recursivamente para impedir ciclos como A -> B -> C -> A.
  with recursive ancestors as (
    select f.id, f.parent_id, 1 as depth
      from public.folders as f
     where f.id = new.parent_id
    union all
    select p.id, p.parent_id, a.depth + 1
      from public.folders as p
      join ancestors as a on p.id = a.parent_id
     where a.id <> new.id
       and a.depth < 64
  )
  select exists (
    select 1 from ancestors where id = new.id or depth >= 64
  )
  into v_cycle_found;

  if v_cycle_found then
    raise exception 'Ciclo ou profundidade máxima excedida: uma pasta não pode ser movida para dentro de uma descendente.'
      using errcode = '23514';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_folders_check_hierarchy on public.folders;
create trigger trg_folders_check_hierarchy
  before insert or update of parent_id, owner_id on public.folders
  for each row
  execute function public.check_folder_hierarchy();

create or replace function public.check_image_integrity()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_folder_owner uuid;
  v_expected_prefix text;
begin
  select f.owner_id
    into v_folder_owner
    from public.folders as f
   where f.id = new.folder_id;

  if v_folder_owner is null then
    raise exception 'A pasta informada para a imagem não existe.'
      using errcode = '23503';
  end if;

  if v_folder_owner <> new.owner_id then
    raise exception 'A imagem deve pertencer ao mesmo dono (owner_id) da pasta.'
      using errcode = '42501';
  end if;

  -- Defesa em profundidade: caminhos no Storage devem iniciar por "{owner_id}/"
  v_expected_prefix := new.owner_id::text || '/';
  if pg_catalog.strpos(new.storage_path, v_expected_prefix) <> 1
     or pg_catalog.strpos(new.thumb_path, v_expected_prefix) <> 1 then
    raise exception 'storage_path e thumb_path devem iniciar pelo prefixo {owner_id}/.'
      using errcode = '23514';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_images_check_integrity on public.images;
create trigger trg_images_check_integrity
  before insert or update of folder_id, owner_id, storage_path, thumb_path on public.images
  for each row
  execute function public.check_image_integrity();

create or replace function public.check_annotation_integrity()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_image_owner uuid;
begin
  select i.owner_id
    into v_image_owner
    from public.images as i
   where i.id = new.image_id;

  if v_image_owner is null then
    raise exception 'A imagem informada para a anotação não existe.'
      using errcode = '23503';
  end if;

  if v_image_owner <> new.owner_id then
    raise exception 'A anotação deve pertencer ao mesmo dono (owner_id) da imagem.'
      using errcode = '42501';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_annotations_check_integrity on public.annotations;
create trigger trg_annotations_check_integrity
  before insert or update of image_id, owner_id on public.annotations
  for each row
  execute function public.check_annotation_integrity();

-- ----------------------------------------------------------------------------
-- 5. Criação Automática de Perfil no Cadastro (auth.users -> public.profiles)
-- ----------------------------------------------------------------------------

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_display_name text;
begin
  v_display_name := coalesce(
    nullif(pg_catalog.btrim(new.raw_user_meta_data ->> 'display_name'), ''),
    nullif(pg_catalog.split_part(coalesce(new.email, ''), '@', 1), ''),
    'Estudante'
  );

  insert into public.profiles (id, display_name)
  values (new.id, pg_catalog.left(v_display_name, 120))
  on conflict (id) do nothing;

  return new;
end;
$$;

-- Impede chamada direta via RPC público a funções internas de trigger
revoke all on function public.handle_new_user() from public, anon, authenticated;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row
  execute function public.handle_new_user();

commit;
