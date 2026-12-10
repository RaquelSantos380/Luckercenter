-- Luckercenter: estrutura base de pedidos.
-- Execute depois de 001_initial_schema.sql e antes das demais migrations.
-- Este arquivo cria apenas orders/order_items e funções de pedido; não recria pets/admin_users.

create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  order_code text not null unique default ('LC-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8))),
  user_id uuid references auth.users(id) on delete set null,
  pet_id uuid references public.pets(id) on delete set null,
  pet_name text not null,
  pet_variation text not null default 'Normal',
  pet_price numeric(10,2) not null default 0 check (pet_price >= 0),
  customer_name text not null,
  customer_email text not null default '',
  roblox_nick text not null,
  customer_message text not null default '',
  status text not null default 'received'
    check (status in ('received','awaiting_payment','paid','preparing','delivered','cancelled')),
  inventory_deducted boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists orders_created_at_idx on public.orders(created_at desc);
create index if not exists orders_user_id_idx on public.orders(user_id);
create index if not exists orders_customer_email_idx on public.orders(lower(customer_email));

create table if not exists public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  pet_id uuid references public.pets(id) on delete set null,
  pet_name text not null,
  pet_variation text not null default 'Normal',
  unit_price numeric(10,2) not null check (unit_price >= 0),
  quantity integer not null check (quantity > 0),
  created_at timestamptz not null default now()
);

create index if not exists order_items_order_id_idx on public.order_items(order_id);

alter table public.orders enable row level security;
alter table public.order_items enable row level security;

drop policy if exists "Order participants can read orders" on public.orders;
create policy "Order participants can read orders"
on public.orders for select to authenticated
using (
  public.is_raky_admin()
  or user_id = auth.uid()
  or (nullif(customer_email, '') is not null
      and lower(customer_email) = lower(coalesce(auth.jwt() ->> 'email', '')))
);

drop policy if exists "Admins can update orders" on public.orders;
create policy "Admins can update orders"
on public.orders for update to authenticated
using (public.is_raky_admin())
with check (public.is_raky_admin());

drop policy if exists "Order participants can read order items" on public.order_items;
create policy "Order participants can read order items"
on public.order_items for select to authenticated
using (
  public.is_raky_admin()
  or exists (
    select 1 from public.orders o
    where o.id = order_items.order_id
      and (
        o.user_id = auth.uid()
        or (nullif(o.customer_email, '') is not null
            and lower(o.customer_email) = lower(coalesce(auth.jwt() ->> 'email', '')))
      )
  )
);

grant select on public.orders, public.order_items to authenticated;
revoke insert, update, delete on public.orders, public.order_items from anon, authenticated;

create or replace function public.create_public_order(
  p_pet_id uuid,
  p_customer_name text,
  p_customer_email text,
  p_roblox_nick text,
  p_customer_message text default ''
)
returns json
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_pet public.pets%rowtype;
  v_order public.orders%rowtype;
begin
  if length(trim(coalesce(p_customer_name, ''))) < 2
     or length(trim(coalesce(p_roblox_nick, ''))) < 2 then
    raise exception 'Preencha seu nome e nick do Roblox.';
  end if;

  select * into v_pet
  from public.pets
  where id = p_pet_id and archived = false and quantity > 0
  for update;

  if not found then
    raise exception 'Este pet não está mais disponível. Atualize o catálogo.';
  end if;

  insert into public.orders (
    user_id, pet_id, pet_name, pet_variation, pet_price,
    customer_name, customer_email, roblox_nick, customer_message,
    inventory_deducted
  ) values (
    auth.uid(), v_pet.id, v_pet.name, coalesce(v_pet.variation, 'Normal'),
    v_pet.price, trim(p_customer_name), coalesce(trim(p_customer_email), ''),
    trim(p_roblox_nick), left(coalesce(p_customer_message, ''), 1000), true
  ) returning * into v_order;

  insert into public.order_items(order_id, pet_id, pet_name, pet_variation, unit_price, quantity)
  values (v_order.id, v_pet.id, v_pet.name, coalesce(v_pet.variation, 'Normal'), v_pet.price, 1);

  update public.pets
  set quantity = quantity - 1, archived = (quantity - 1 = 0)
  where id = v_pet.id;

  return json_build_object('id', v_order.id, 'order_code', v_order.order_code, 'status', v_order.status);
end;
$function$;

create or replace function public.cancel_public_order(p_order_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_order public.orders%rowtype;
begin
  select * into v_order from public.orders where id = p_order_id for update;
  if not found then raise exception 'Pedido não encontrado.'; end if;

  if v_order.user_id is not null then
    if auth.uid() is null or v_order.user_id <> auth.uid() then
      raise exception 'Você não tem permissão para cancelar este pedido.';
    end if;
  elsif nullif(v_order.customer_email, '') is not null
        and lower(v_order.customer_email) <> lower(coalesce(auth.jwt() ->> 'email', '')) then
    raise exception 'Você não tem permissão para cancelar este pedido.';
  end if;

  if v_order.status = 'cancelled' then return; end if;
  if v_order.status not in ('received', 'awaiting_payment') then
    raise exception 'Este pedido não pode mais ser cancelado pelo cliente.';
  end if;

  if coalesce(v_order.inventory_deducted, false) then
    update public.pets p
    set quantity = p.quantity + oi.quantity, archived = false
    from public.order_items oi
    where oi.order_id = p_order_id and p.id = oi.pet_id;
  end if;

  update public.orders set status = 'cancelled', inventory_deducted = false
  where id = p_order_id;
end;
$function$;

create or replace function public.claim_guest_order(p_order_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_order public.orders%rowtype;
begin
  if auth.uid() is null then raise exception 'Entre na sua conta para vincular o pedido.'; end if;
  select * into v_order from public.orders where id = p_order_id for update;
  if not found then raise exception 'Pedido não encontrado.'; end if;
  if v_order.user_id = auth.uid() then return; end if;
  if v_order.user_id is not null then raise exception 'Este pedido já está vinculado a outra conta.'; end if;
  if nullif(v_order.customer_email, '') is not null
     and lower(v_order.customer_email) <> lower(coalesce(auth.jwt() ->> 'email', '')) then
    raise exception 'Entre com o mesmo e-mail usado no pedido para vinculá-lo.';
  end if;
  update public.orders set user_id = auth.uid() where id = p_order_id and user_id is null;
end;
$function$;

create or replace function public.complete_order_delivery(p_order_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $function$
begin
  if not public.is_raky_admin() then raise exception 'Acesso negado'; end if;
  update public.orders set status = 'delivered'
  where id = p_order_id and status <> 'cancelled';
  if not found then raise exception 'Pedido não encontrado ou cancelado.'; end if;
end;
$function$;

create or replace function public.delete_order_history(p_order_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $function$
begin
  if not public.is_raky_admin() then raise exception 'Acesso negado'; end if;
  if not exists (select 1 from public.orders where id = p_order_id and status in ('delivered','cancelled')) then
    raise exception 'Somente pedidos finalizados podem ser excluídos do histórico.';
  end if;
  delete from public.orders where id = p_order_id;
end;
$function$;

revoke all on function public.create_public_order(uuid,text,text,text,text) from public;
grant execute on function public.create_public_order(uuid,text,text,text,text) to anon, authenticated;
revoke all on function public.cancel_public_order(uuid) from public;
grant execute on function public.cancel_public_order(uuid) to authenticated;
revoke all on function public.claim_guest_order(uuid) from public;
grant execute on function public.claim_guest_order(uuid) to authenticated;
revoke all on function public.complete_order_delivery(uuid) from public;
grant execute on function public.complete_order_delivery(uuid) to authenticated;
revoke all on function public.delete_order_history(uuid) from public;
grant execute on function public.delete_order_history(uuid) to authenticated;

notify pgrst, 'reload schema';
