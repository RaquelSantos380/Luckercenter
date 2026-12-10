-- Raky Pets: configuração pública do aviso de ausência da vendedora
create table if not exists public.shop_settings (
  id integer primary key default 1 check (id = 1),
  seller_absent boolean not null default false,
  seller_return_at timestamptz,
  updated_at timestamptz not null default now()
);

insert into public.shop_settings (id, seller_absent)
values (1, false)
on conflict (id) do nothing;

alter table public.shop_settings enable row level security;

drop policy if exists "Public can read shop settings" on public.shop_settings;
create policy "Public can read shop settings"
on public.shop_settings for select
to anon, authenticated
using (true);

drop policy if exists "Admins can insert shop settings" on public.shop_settings;
create policy "Admins can insert shop settings"
on public.shop_settings for insert
to authenticated
with check (public.is_raky_admin());

drop policy if exists "Admins can update shop settings" on public.shop_settings;
create policy "Admins can update shop settings"
on public.shop_settings for update
to authenticated
using (public.is_raky_admin())
with check (public.is_raky_admin());

grant select on public.shop_settings to anon, authenticated;
grant insert, update on public.shop_settings to authenticated;

-- Compatibilidade com instalações que já tinham a tabela criada.
alter table public.shop_settings add column if not exists seller_return_at timestamptz;
