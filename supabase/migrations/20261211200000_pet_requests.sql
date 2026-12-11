-- Luckercenter: encomendas personalizadas de pets fora do catálogo.
create table if not exists public.pet_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  customer_name text not null check (char_length(trim(customer_name)) between 2 and 100),
  customer_email text not null,
  roblox_nick text not null check (char_length(trim(roblox_nick)) between 2 and 40),
  image_path text not null,
  offered_price numeric(10,2) not null check (offered_price > 0),
  status text not null default 'pending'
    check (status in ('pending','countered','accepted','declined','counter_accepted','counter_rejected','completed')),
  counter_price numeric(10,2),
  seller_message text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  responded_at timestamptz,
  completed_at timestamptz
);

create index if not exists pet_requests_user_created_idx
  on public.pet_requests(user_id, created_at desc);
create index if not exists pet_requests_status_created_idx
  on public.pet_requests(status, created_at desc);

alter table public.pet_requests enable row level security;

drop policy if exists "Luckercenter customers read own pet requests" on public.pet_requests;
create policy "Luckercenter customers read own pet requests"
on public.pet_requests for select to authenticated
using (user_id = (select auth.uid()) or public.is_raky_admin());

drop policy if exists "Luckercenter customers create own pet requests" on public.pet_requests;
create policy "Luckercenter customers create own pet requests"
on public.pet_requests for insert to authenticated
with check (
  user_id = (select auth.uid())
  and lower(customer_email) = lower(coalesce(auth.jwt()->>'email',''))
);

drop policy if exists "Luckercenter admins manage pet requests" on public.pet_requests;
create policy "Luckercenter admins manage pet requests"
on public.pet_requests for all to authenticated
using (public.is_raky_admin())
with check (public.is_raky_admin());

grant select, insert, update, delete on public.pet_requests to authenticated;

-- Imagens privadas: cada cliente envia e visualiza somente a própria imagem;
-- a equipe administrativa pode visualizar e excluir imagens das propostas.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'order-request-images',
  'order-request-images',
  false,
  5242880,
  array['image/jpeg','image/png','image/webp']
)
on conflict (id) do update
set public = false,
    file_size_limit = 5242880,
    allowed_mime_types = array['image/jpeg','image/png','image/webp'];

drop policy if exists "Luckercenter customers upload own request images" on storage.objects;
create policy "Luckercenter customers upload own request images"
on storage.objects for insert to authenticated
with check (
  bucket_id = 'order-request-images'
  and (storage.foldername(name))[1] = (select auth.uid())::text
);

drop policy if exists "Luckercenter participants read request images" on storage.objects;
create policy "Luckercenter participants read request images"
on storage.objects for select to authenticated
using (
  bucket_id = 'order-request-images'
  and (
    public.is_raky_admin()
    or (storage.foldername(name))[1] = (select auth.uid())::text
  )
);

drop policy if exists "Luckercenter admins delete request images" on storage.objects;
create policy "Luckercenter admins delete request images"
on storage.objects for delete to authenticated
using (
  bucket_id = 'order-request-images'
  and public.is_raky_admin()
);

create table if not exists public.pet_request_messages (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.pet_requests(id) on delete cascade,
  sender_id uuid not null references auth.users(id) on delete cascade,
  sender_role text not null check (sender_role in ('seller','customer')),
  message text not null check (char_length(trim(message)) between 1 and 2000),
  created_at timestamptz not null default now()
);

create index if not exists pet_request_messages_request_created_idx
  on public.pet_request_messages(request_id, created_at);

alter table public.pet_request_messages enable row level security;

drop policy if exists "Luckercenter participants read request messages" on public.pet_request_messages;
create policy "Luckercenter participants read request messages"
on public.pet_request_messages for select to authenticated
using (
  public.is_raky_admin()
  or exists (
    select 1 from public.pet_requests r
    where r.id = request_id and r.user_id = (select auth.uid())
  )
);

drop policy if exists "Luckercenter participants send request messages" on public.pet_request_messages;
create policy "Luckercenter participants send request messages"
on public.pet_request_messages for insert to authenticated
with check (
  (
    sender_role = 'seller'
    and sender_id = (select auth.uid())
    and public.is_raky_admin()
  )
  or
  (
    sender_role = 'customer'
    and sender_id = (select auth.uid())
    and exists (
      select 1 from public.pet_requests r
      where r.id = request_id
        and r.user_id = (select auth.uid())
        and r.status in ('accepted','counter_accepted')
    )
  )
);

grant select, insert on public.pet_request_messages to authenticated;

create or replace function public.respond_to_pet_request(
  p_request_id uuid,
  p_response text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_request public.pet_requests%rowtype;
begin
  select * into v_request
  from public.pet_requests
  where id = p_request_id
  for update;

  if not found then
    raise exception 'Encomenda não encontrada.';
  end if;

  if v_request.user_id <> auth.uid() then
    raise exception 'Você não tem acesso a esta encomenda.';
  end if;

  if v_request.status <> 'countered' then
    raise exception 'Esta contraproposta não está mais aguardando resposta.';
  end if;

  if p_response not in ('accept','reject') then
    raise exception 'Resposta inválida.';
  end if;

  update public.pet_requests
  set status = case
        when p_response = 'accept' then 'counter_accepted'
        else 'counter_rejected'
      end,
      updated_at = now()
  where id = p_request_id;
end;
$$;

revoke all on function public.respond_to_pet_request(uuid,text) from public;
grant execute on function public.respond_to_pet_request(uuid,text) to authenticated;

notify pgrst, 'reload schema';
