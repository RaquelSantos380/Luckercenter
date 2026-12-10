-- Corrige a compra individual: reserva o estoque na mesma transação do pedido.
-- A linha do pet é bloqueada para impedir duas compras simultâneas da última unidade.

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

  -- Bloqueia a linha até o pedido e a reserva serem concluídos.
  select *
    into v_pet
    from public.pets
   where id = p_pet_id
     and archived = false
     and quantity > 0
   for update;

  if not found then
    raise exception 'Este pet não está mais disponível. Atualize o catálogo.';
  end if;

  insert into public.orders (
    user_id,
    pet_id,
    pet_name,
    pet_variation,
    pet_price,
    customer_name,
    customer_email,
    roblox_nick,
    customer_message,
    inventory_deducted
  )
  values (
    auth.uid(),
    v_pet.id,
    v_pet.name,
    coalesce(v_pet.variation, 'Normal'),
    v_pet.price,
    trim(p_customer_name),
    coalesce(trim(p_customer_email), ''),
    trim(p_roblox_nick),
    left(coalesce(p_customer_message, ''), 1000),
    true
  )
  returning * into v_order;

  insert into public.order_items (
    order_id, pet_id, pet_name, pet_variation, unit_price, quantity
  )
  values (
    v_order.id, v_pet.id, v_pet.name,
    coalesce(v_pet.variation, 'Normal'), v_pet.price, 1
  );

  update public.pets
     set quantity = quantity - 1,
         archived = (quantity - 1 = 0)
   where id = v_pet.id;

  return json_build_object(
    'id', v_order.id,
    'order_code', v_order.order_code,
    'status', v_order.status
  );
end;
$function$;

notify pgrst, 'reload schema';
