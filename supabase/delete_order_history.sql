-- Raky Pets: funções seguras para vincular pedidos de visitante e limpar o histórico.
-- Execute este arquivo uma vez no SQL Editor do Supabase.

-- Após o login com Google, vincula à conta o pedido criado como visitante
-- neste mesmo navegador. O ID UUID é guardado localmente durante o checkout.
create or replace function public.claim_guest_order(p_order_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_email text;
begin
  if auth.uid() is null then
    raise exception 'É necessário entrar com Google para vincular o pedido';
  end if;

  v_email := auth.jwt() ->> 'email';

  update public.orders
     set user_id = auth.uid(),
         customer_email = coalesce(nullif(customer_email, ''), v_email)
   where id = p_order_id
     and user_id is null
     and (
       customer_email is null
       or customer_email = ''
       or lower(customer_email) = lower(v_email)
     );

  return found;
end;
$$;

revoke all on function public.claim_guest_order(uuid) from public;
grant execute on function public.claim_guest_order(uuid) to authenticated;

-- Permite à administradora remover pedidos de teste, ativos ou concluídos.
create or replace function public.delete_order_history(p_order_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_status text;
begin
  if not public.is_raky_admin() then
    raise exception 'Acesso negado';
  end if;

  select status
    into v_status
    from public.orders
   where id = p_order_id
   for update;

  if not found then
    raise exception 'Pedido não encontrado';
  end if;

  delete from public.order_items where order_id = p_order_id;
  delete from public.orders where id = p_order_id;
end;
$$;

revoke all on function public.delete_order_history(uuid) from public;
grant execute on function public.delete_order_history(uuid) to authenticated;
