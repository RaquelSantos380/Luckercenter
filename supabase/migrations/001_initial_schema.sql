-- Raky Pets Manager: schema inicial
-- A tabela pets guarda o estado de trabalho do painel.
-- publication_items guarda snapshots imutáveis usados pelo catálogo público.

create extension if not exists pgcrypto;

create table public.admin_users (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create or replace function public.is_raky_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.admin_users
    where user_id = (select auth.uid())
  );
$$;

create table public.pets (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 1 and 100),
  variation text not null default 'Normal' check (length(trim(variation)) between 1 and 20),
  image_path text,
  image_url text,
  price numeric(10,2) not null check (price >= 0),
  quantity integer not null default 0 check (quantity >= 0),
  archived boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users(id)
);

create index pets_name_search_idx on public.pets using gin (to_tsvector('simple', name));
create index pets_updated_at_idx on public.pets(updated_at desc);

create table public.price_history (
  id bigint generated always as identity primary key,
  pet_id uuid not null references public.pets(id) on delete restrict,
  old_price numeric(10,2),
  new_price numeric(10,2) not null,
  changed_at timestamptz not null default now(),
  changed_by uuid
);

create table public.inventory_history (
  id bigint generated always as identity primary key,
  pet_id uuid not null references public.pets(id) on delete restrict,
  old_quantity integer,
  new_quantity integer not null,
  reason text not null default 'manual',
  changed_at timestamptz not null default now(),
  changed_by uuid
);

create table public.publications (
  id uuid primary key default gen_random_uuid(),
  version bigint generated always as identity unique,
  published_at timestamptz not null default now(),
  published_by uuid references auth.users(id),
  backup_status text not null default 'pending'
    check (backup_status in ('pending','done','failed')),
  backup_filename text,
  backup_error text
);

create table public.publication_items (
  id bigint generated always as identity primary key,
  publication_id uuid not null references public.publications(id) on delete cascade,
  pet_id uuid not null,
  snapshot jsonb not null,
  unique(publication_id, pet_id)
);

create index publication_items_publication_idx
  on public.publication_items(publication_id);

create or replace function public.touch_pet_updated_at()
returns trigger language plpgsql
set search_path = public
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger pets_touch_updated_at
before update on public.pets
for each row execute function public.touch_pet_updated_at();

create or replace function public.record_pet_changes()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'UPDATE' then
    if new.price is distinct from old.price then
      insert into public.price_history(pet_id, old_price, new_price, changed_by)
      values (new.id, old.price, new.price, auth.uid());
    end if;
    if new.quantity is distinct from old.quantity then
      insert into public.inventory_history(pet_id, old_quantity, new_quantity, reason, changed_by)
      values (new.id, old.quantity, new.quantity, 'manual', auth.uid());
    end if;
  elsif tg_op = 'INSERT' then
    insert into public.inventory_history(pet_id, old_quantity, new_quantity, reason, changed_by)
    values (new.id, null, new.quantity, 'initial', auth.uid());
  end if;
  return new;
end;
$$;

create trigger pets_record_changes
after insert or update on public.pets
for each row execute function public.record_pet_changes();

-- Publicação atômica: cria uma versão imutável do catálogo.
-- As edições no cadastro de trabalho não são visíveis ao público até esta RPC.
create or replace function public.publish_changes()
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_publication_id uuid;
begin
  if not public.is_raky_admin() then
    raise exception 'Acesso negado';
  end if;

  perform pg_advisory_xact_lock(hashtext('raky-pets-publish'));

  insert into public.publications(published_by)
  values (auth.uid())
  returning id into v_publication_id;

  insert into public.publication_items(publication_id, pet_id, snapshot)
  select
    v_publication_id,
    p.id,
    jsonb_build_object(
      'id', p.id,
      'name', p.name,
      'variation', p.variation,
      'image_url', p.image_url,
      'image_path', p.image_path,
      'price', p.price,
      'quantity', p.quantity,
      'available', (p.quantity > 0)
    )
  from public.pets p
  where p.archived = false;

  return v_publication_id;
end;
$$;

revoke all on function public.publish_changes() from public;
grant execute on function public.publish_changes() to authenticated;

alter table public.admin_users enable row level security;
alter table public.pets enable row level security;
alter table public.price_history enable row level security;
alter table public.inventory_history enable row level security;
alter table public.publications enable row level security;
alter table public.publication_items enable row level security;

create policy "admins can read own admin record"
on public.admin_users for select
to authenticated using (user_id = (select auth.uid()));

create policy "admins manage pets"
on public.pets for all
to authenticated using (public.is_raky_admin())
with check (public.is_raky_admin());

create policy "admins read price history"
on public.price_history for select
to authenticated using (public.is_raky_admin());

create policy "admins read inventory history"
on public.inventory_history for select
to authenticated using (public.is_raky_admin());

create policy "admins read publications"
on public.publications for select
to authenticated using (public.is_raky_admin());

create policy "admins read publication items"
on public.publication_items for select
to authenticated using (public.is_raky_admin());

-- O acesso público ao catálogo será feito por uma Edge Function dedicada,
-- que retorna somente o snapshot mais recente e nunca lê os dados de rascunho.
