-- Raky Pets: comunicação vinculada a cada pedido
create table if not exists public.order_messages (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  sender_role text not null check (sender_role in ('seller','customer')),
  sender_id uuid not null references auth.users(id) on delete cascade,
  message text not null check (char_length(trim(message)) between 1 and 2000),
  delivery_start timestamptz,
  delivery_end timestamptz,
  created_at timestamptz not null default now(),
  constraint order_messages_delivery_window_check
    check ((delivery_start is null and delivery_end is null) or
           (delivery_start is not null and delivery_end is not null and delivery_end > delivery_start))
);

create index if not exists order_messages_order_created_idx
  on public.order_messages(order_id, created_at);

alter table public.order_messages enable row level security;

drop policy if exists "Order participants can read messages" on public.order_messages;
create policy "Order participants can read messages"
on public.order_messages for select to authenticated
using (
  public.is_raky_admin()
  or exists (
    select 1 from public.orders o
    where o.id = order_messages.order_id
      and (
        o.user_id = auth.uid()
        or (nullif(o.customer_email, '') is not null
            and lower(o.customer_email) = lower(coalesce(auth.jwt() ->> 'email', '')))
      )
  )
);

drop policy if exists "Order participants can send messages" on public.order_messages;
create policy "Order participants can send messages"
on public.order_messages for insert to authenticated
with check (
  sender_id = auth.uid()
  and (
    (sender_role = 'seller' and public.is_raky_admin())
    or
    (sender_role = 'customer' and exists (
      select 1 from public.orders o
      where o.id = order_messages.order_id
        and (
          o.user_id = auth.uid()
          or (nullif(o.customer_email, '') is not null
              and lower(o.customer_email) = lower(coalesce(auth.jwt() ->> 'email', '')))
        )
        and o.status not in ('delivered','cancelled')
    ))
  )
);

grant select, insert on public.order_messages to authenticated;
notify pgrst, 'reload schema';
