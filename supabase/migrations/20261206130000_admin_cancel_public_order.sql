-- Cancelamento administrativo de encomendas com devolução idempotente do estoque.
create or replace function public.admin_cancel_public_order(p_order_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order public.orders%rowtype;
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
    raise exception 'Pedido não encontrado';
  end if;

  if v_order.status = 'cancelled' then
    return;
  end if;

  if v_order.status = 'delivered' then
    raise exception 'Não é possível cancelar um pedido já entregue';
  end if;

  -- Só devolve se a encomenda realmente reservou o estoque na criação.
  -- A trava no pedido e a flag impedem devolução duplicada.
  if coalesce(v_order.inventory_deducted, false) then
    update public.pets p
       set quantity = p.quantity + oi.quantity,
           archived = false
      from public.order_items oi
     where oi.order_id = p_order_id
       and p.id = oi.pet_id;
  end if;

  update public.orders
     set status = 'cancelled',
         inventory_deducted = false
   where id = p_order_id;
end;
$$;

revoke all on function public.admin_cancel_public_order(uuid) from public;
grant execute on function public.admin_cancel_public_order(uuid) to authenticated;
notify pgrst, 'reload schema';
