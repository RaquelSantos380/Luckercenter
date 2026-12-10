-- Autoriza a conta da Lucker como administradora da Luckercenter.
insert into public.admin_users (user_id)
values ('37828c97-5ec6-41f2-b702-d5674a69ead0'::uuid)
on conflict (user_id) do nothing;
