-- Luckercenter: armazenamento público das fotos dos pets.
-- As imagens podem ser vistas no catálogo; somente a administradora pode enviar,
-- alterar ou excluir arquivos dentro da própria pasta de usuário.

insert into storage.buckets (id, name, public)
values ('pet-images', 'pet-images', true)
on conflict (id) do update set public = true;

drop policy if exists "Luckercenter public can view pet images" on storage.objects;
create policy "Luckercenter public can view pet images"
on storage.objects for select
to anon, authenticated
using (bucket_id = 'pet-images');

drop policy if exists "Luckercenter admin can upload pet images" on storage.objects;
create policy "Luckercenter admin can upload pet images"
on storage.objects for insert
to authenticated
with check (
  bucket_id = 'pet-images'
  and public.is_raky_admin()
  and (storage.foldername(name))[1] = (select auth.uid())::text
);

drop policy if exists "Luckercenter admin can update pet images" on storage.objects;
create policy "Luckercenter admin can update pet images"
on storage.objects for update
to authenticated
using (
  bucket_id = 'pet-images'
  and public.is_raky_admin()
  and (storage.foldername(name))[1] = (select auth.uid())::text
)
with check (
  bucket_id = 'pet-images'
  and public.is_raky_admin()
  and (storage.foldername(name))[1] = (select auth.uid())::text
);

drop policy if exists "Luckercenter admin can delete pet images" on storage.objects;
create policy "Luckercenter admin can delete pet images"
on storage.objects for delete
to authenticated
using (
  bucket_id = 'pet-images'
  and public.is_raky_admin()
  and (storage.foldername(name))[1] = (select auth.uid())::text
);
