-- EG Estética: álbuns, fotos, configuração do WhatsApp e regras de acesso.
-- Visitante só lê o que está publicado. Só quem está em private.admins altera.

create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to anon, authenticated;

create table private.admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  criado_em timestamptz not null default now()
);
alter table private.admins enable row level security;
revoke all on private.admins from public, anon, authenticated;

create function private.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from private.admins a where a.user_id = (select auth.uid()));
$$;
revoke all on function private.is_admin() from public;
grant execute on function private.is_admin() to anon, authenticated;

-- O painel usa isto só para mostrar a tela certa; quem protege são as policies.
create function public.sou_admin() returns boolean
language sql stable security invoker set search_path = '' as $$ select private.is_admin(); $$;
revoke all on function public.sou_admin() from public, anon;
grant execute on function public.sou_admin() to authenticated;

create table public.albuns (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (char_length(btrim(nome)) between 1 and 80),
  descricao text check (char_length(descricao) <= 300),
  capa_id uuid,
  ordem integer not null default 0,
  publicado boolean not null default true,
  criado_em timestamptz not null default now()
);

create table public.fotos (
  id uuid primary key default gen_random_uuid(),
  album_id uuid not null references public.albuns(id) on delete cascade,
  caminho text not null unique check (caminho ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.jpg$'),
  miniatura text not null unique check (miniatura ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}_p\.jpg$'),
  criado_em timestamptz not null default now(),
  unique (id, album_id)
);
create index fotos_album_idx on public.fotos (album_id, criado_em);

-- A capa tem de ser uma foto do próprio álbum.
alter table public.albuns add constraint albuns_capa_fk
  foreign key (capa_id, id) references public.fotos (id, album_id) on delete set null (capa_id);
create index albuns_capa_idx on public.albuns (capa_id, id);

create table public.config (
  id integer primary key default 1 check (id = 1),
  whatsapp text not null check (whatsapp ~ '^55[1-9][0-9]{9,10}$')
);
insert into public.config (whatsapp) values ('5551995544752');

alter table public.albuns enable row level security;
alter table public.fotos  enable row level security;
alter table public.config enable row level security;

revoke all on public.albuns, public.fotos, public.config from anon, authenticated;
grant select on public.albuns, public.fotos, public.config to anon, authenticated;
grant insert, update, delete on public.albuns to authenticated;
grant insert, delete on public.fotos to authenticated;
grant update (whatsapp) on public.config to authenticated;

create policy "le albuns publicados" on public.albuns for select to anon, authenticated
  using (publicado or (select private.is_admin()));
create policy "admin cria album" on public.albuns for insert to authenticated
  with check ((select private.is_admin()));
create policy "admin edita album" on public.albuns for update to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));
create policy "admin apaga album" on public.albuns for delete to authenticated
  using ((select private.is_admin()));

create policy "le fotos de albuns publicados" on public.fotos for select to anon, authenticated
  using ((select private.is_admin()) or exists (
    select 1 from public.albuns a where a.id = album_id and a.publicado));
create policy "admin adiciona foto" on public.fotos for insert to authenticated
  with check ((select private.is_admin()));
create policy "admin apaga foto" on public.fotos for delete to authenticated
  using ((select private.is_admin()));

create policy "le config" on public.config for select to anon, authenticated using (true);
create policy "admin edita config" on public.config for update to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));

-- Arquivos: leitura pública por link, até 5 MB, só JPEG.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('galeria', 'galeria', true, 5242880, array['image/jpeg']);

create policy "admin ve arquivos" on storage.objects for select to authenticated
  using (bucket_id = 'galeria' and (select private.is_admin()));
create policy "admin envia arquivos" on storage.objects for insert to authenticated
  with check (bucket_id = 'galeria' and (select private.is_admin())
    and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}(_p)?\.jpg$');
create policy "admin apaga arquivos" on storage.objects for delete to authenticated
  using (bucket_id = 'galeria' and (select private.is_admin()));
