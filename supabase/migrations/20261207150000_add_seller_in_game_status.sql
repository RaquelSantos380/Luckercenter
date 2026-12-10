-- Aviso manual de disponibilidade da vendedora dentro do Adopt Me
alter table public.shop_settings
  add column if not exists seller_in_game boolean not null default false;

notify pgrst, 'reload schema';
