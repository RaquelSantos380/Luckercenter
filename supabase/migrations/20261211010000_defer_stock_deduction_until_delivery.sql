-- Luckercenter: o estoque só é descontado quando o vendedor marca o pedido como entregue.
-- Pedidos pendentes continuam visíveis e não reservam nem reduzem o estoque.
-- Pedidos antigos com inventory_deducted = true preservam o desconto já realizado.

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
    user_id, pet_id, pet_name, pet_variation, pet_price,
    customer_name, customer_email, roblox_nick, customer_message,
    inventory_deducted
  )
  values (
    auth.uid(), v_pet.id, v_pet.name, coalesce(v_pet.variation, 'Normal'),
    v_pet.price, trim(p_customer_name), coalesce(trim(p_customer_email), ''),
    trim(p_roblox_nick), left(coalesce(p_customer_message, ''), 1000),
    false
  )
  returning * into v_order;

  insert into public.order_items (
    order_id, pet_id, pet_name, pet_variation, unit_price, quantity
  )
  values (
    v_order.id, v_pet.id, v_pet.name,
    coalesce(v_pet.variation, 'Normal'), v_pet.price, 1
  );

  return json_build_object(
    'id', v_order.id,
    'order_code', v_order.order_code,
    'status', v_order.status
  );
end;
$function$;

revoke all on function public.create_public_order(uuid, text, text, text, text) from public;
grant execute on function public.create_public_order(uuid, text, text, text, text) to anon, authenticated;


create or replace function public.create_grouped_public_order(
  p_request_id uuid,
  p_items jsonb,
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
  v_item record;
  v_pet public.pets%rowtype;
  v_first_pet public.pets%rowtype;
  v_order public.orders%rowtype;
  v_existing public.public_order_requests%rowtype;
  v_total numeric := 0;
  v_count integer := 0;
  v_fingerprint text;
begin
  if p_request_id is null then
    raise exception 'Identificador da tentativa ausente. Atualize a página e tente novamente.';
  end if;

  if length(trim(coalesce(p_customer_name, ''))) < 2
     or length(trim(coalesce(p_roblox_nick, ''))) < 2 then
    raise exception 'Preencha corretamente seus dados.';
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array'
     or jsonb_array_length(p_items) = 0 then
    raise exception 'O carrinho está vazio.';
  end if;

  v_fingerprint := md5(jsonb_build_object(
    'items', p_items,
    'customer_name', trim(p_customer_name),
    'customer_email', coalesce(trim(p_customer_email), ''),
    'roblox_nick', trim(p_roblox_nick),
    'customer_message', left(coalesce(p_customer_message, ''), 1000),
    'user_id', auth.uid()
  )::text);

  perform pg_advisory_xact_lock(hashtextextended(p_request_id::text, 0));

  select * into v_existing
    from public.public_order_requests
   where request_id = p_request_id;

  if found then
    if v_existing.request_fingerprint <> v_fingerprint then
      raise exception 'Esta tentativa já foi usada para outro carrinho. Atualize e inicie um novo pedido.';
    end if;

    select * into v_order
      from public.orders
     where id = v_existing.order_id;

    if not found then
      raise exception 'O pedido associado a esta tentativa não está mais disponível.';
    end if;

    return json_build_object(
      'id', v_order.id,
      'order_code', v_order.order_code,
      'status', v_order.status,
      'total', v_order.pet_price
    );
  end if;

  -- Valida e bloqueia os pets, mas não reserva nem desconta unidades.
  for v_item in
    select (value->>'pet_id')::uuid as pet_id,
           sum((value->>'quantity')::integer)::integer as quantity
      from jsonb_array_elements(p_items)
     group by (value->>'pet_id')::uuid
     order by (value->>'pet_id')::uuid
  loop
    if v_item.pet_id is null or v_item.quantity is null or v_item.quantity < 1 then
      raise exception 'Quantidade ou pet inválido no carrinho.';
    end if;

    select * into v_pet
      from public.pets
     where id = v_item.pet_id
       and archived = false
       and quantity >= v_item.quantity
     for update;

    if not found then
      raise exception 'Um dos pets não está disponível. Atualize o carrinho.';
    end if;

    if v_count = 0 then
      v_first_pet := v_pet;
    end if;

    v_total := v_total + (v_pet.price * v_item.quantity);
    v_count := v_count + 1;
  end loop;

  insert into public.orders (
    user_id, pet_id, pet_name, pet_variation, pet_price,
    customer_name, customer_email, roblox_nick,
    customer_message, inventory_deducted
  )
  values (
    auth.uid(), v_first_pet.id,
    case when v_count = 1 then v_first_pet.name
         else 'Pedido com ' || v_count || ' tipos de pets' end,
    v_first_pet.variation, v_total,
    trim(p_customer_name), coalesce(trim(p_customer_email), ''),
    trim(p_roblox_nick), left(coalesce(p_customer_message, ''), 1000),
    false
  )
  returning * into v_order;

  for v_item in
    select (value->>'pet_id')::uuid as pet_id,
           sum((value->>'quantity')::integer)::integer as quantity
      from jsonb_array_elements(p_items)
     group by (value->>'pet_id')::uuid
     order by (value->>'pet_id')::uuid
  loop
    select * into v_pet
      from public.pets
     where id = v_item.pet_id;

    insert into public.order_items (
      order_id, pet_id, pet_name, pet_variation, unit_price, quantity
    )
    values (
      v_order.id, v_pet.id, v_pet.name,
      coalesce(v_pet.variation, 'Normal'), v_pet.price, v_item.quantity
    );
  end loop;

  insert into public.public_order_requests(request_id, request_fingerprint, order_id)
  values (p_request_id, v_fingerprint, v_order.id);

  return json_build_object(
    'id', v_order.id,
    'order_code', v_order.order_code,
    'status', v_order.status,
    'total', v_total
  );
end;
$function$;

revoke all on function public.create_grouped_public_order(uuid, jsonb, text, text, text, text) from public;
grant execute on function public.create_grouped_public_order(uuid, jsonb, text, text, text, text) to anon, authenticated;


create or replace function public.complete_order_delivery(p_order_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_order public.orders%rowtype;
  v_item record;
  v_pet public.pets%rowtype;
  v_has_items boolean := false;
begin
  if not public.is_raky_admin() then
    raise exception 'Acesso negado';
  end if;

  select *
    into v_order
    from public.orders
   where id = p_order_id
   for update;

  if not found then
    raise exception 'Pedido não encontrado.';
  end if;

  if v_order.status = 'cancelled' then
    raise exception 'Pedido cancelado não pode ser entregue.';
  end if;

  -- A operação é idempotente: não desconta novamente se já foi entregue.
  if v_order.status = 'delivered' then
    return;
  end if;

  -- Pedidos antigos já tinham o estoque descontado na criação.
  -- Só pedidos novos (inventory_deducted = false) descontam agora.
  if not coalesce(v_order.inventory_deducted, false) then
    select exists (
      select 1 from public.order_items where order_id = p_order_id
    ) into v_has_items;

    if v_has_items then
      for v_item in
        select pet_id, sum(quantity)::integer as quantity
          from public.order_items
         where order_id = p_order_id
           and pet_id is not null
         group by pet_id
         order by pet_id
      loop
        select * into v_pet
          from public.pets
         where id = v_item.pet_id
           and archived = false
           and quantity >= v_item.quantity
         for update;

        if not found then
          raise exception 'Estoque insuficiente para entregar % (quantidade solicitada: %). O pedido continua em preparação.',
            (select pet_name from public.order_items
              where order_id = p_order_id and pet_id = v_item.pet_id limit 1),
            v_item.quantity;
        end if;

        update public.pets
           set quantity = quantity - v_item.quantity,
               archived = (quantity - v_item.quantity = 0)
         where id = v_item.pet_id;
      end loop;
    elsif v_order.pet_id is not null then
      select * into v_pet
        from public.pets
       where id = v_order.pet_id
         and archived = false
         and quantity >= 1
       for update;

      if not found then
        raise exception 'Estoque insuficiente para entregar este pedido. O pedido continua em preparação.';
      end if;

      update public.pets
         set quantity = quantity - 1,
             archived = (quantity - 1 = 0)
       where id = v_order.pet_id;
    end if;

    update public.orders
       set inventory_deducted = true
     where id = p_order_id;
  end if;

  update public.orders
     set status = 'delivered'
   where id = p_order_id;

  -- Atualiza o snapshot público automaticamente: pet esgotado some do catálogo.
  perform public.publish_changes();
end;
$function$;

revoke all on function public.complete_order_delivery(uuid) from public;
grant execute on function public.complete_order_delivery(uuid) to authenticated;

notify pgrst, 'reload schema';
