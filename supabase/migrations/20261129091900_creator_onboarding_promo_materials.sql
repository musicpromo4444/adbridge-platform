-- Admin-managed promotional materials for the mandatory Creator verification post.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('creator-promo','creator-promo',false,104857600,array['image/jpeg','image/png','image/webp','video/mp4'])
on conflict(id) do update set public=false,file_size_limit=104857600,allowed_mime_types=excluded.allowed_mime_types;

create table if not exists public.creator_promo_materials(
 id uuid primary key default gen_random_uuid(),
 title text not null check(length(trim(title)) between 2 and 120),
 instructions text not null default '',
 suggested_copy text not null default '',
 image_path text,
 video_path text,
 is_active boolean not null default true,
 sort_order integer not null default 0,
 created_by uuid references public.profiles(id) on delete set null,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 constraint creator_promo_materials_has_media check(image_path is not null or video_path is not null)
);
alter table public.creator_promo_materials enable row level security;
revoke all on public.creator_promo_materials from anon;
grant select,insert,update,delete on public.creator_promo_materials to authenticated;
drop policy if exists creator_promo_materials_creator_read on public.creator_promo_materials;
create policy creator_promo_materials_creator_read on public.creator_promo_materials
 for select to authenticated using(private.current_user_profile_role() in ('creator','publisher','admin'));
drop policy if exists creator_promo_materials_admin_write on public.creator_promo_materials;
create policy creator_promo_materials_admin_write on public.creator_promo_materials
 for all to authenticated using(private.current_user_profile_role()='admin')
 with check(private.current_user_profile_role()='admin');

drop policy if exists creator_promo_assets_creator_read on storage.objects;
create policy creator_promo_assets_creator_read on storage.objects
 for select to authenticated using(bucket_id='creator-promo' and private.current_user_profile_role() in ('creator','publisher','admin'));
drop policy if exists creator_promo_assets_admin_insert on storage.objects;
create policy creator_promo_assets_admin_insert on storage.objects
 for insert to authenticated with check(bucket_id='creator-promo' and private.current_user_profile_role()='admin');
drop policy if exists creator_promo_assets_admin_update on storage.objects;
create policy creator_promo_assets_admin_update on storage.objects
 for update to authenticated using(bucket_id='creator-promo' and private.current_user_profile_role()='admin')
 with check(bucket_id='creator-promo' and private.current_user_profile_role()='admin');
drop policy if exists creator_promo_assets_admin_delete on storage.objects;
create policy creator_promo_assets_admin_delete on storage.objects
 for delete to authenticated using(bucket_id='creator-promo' and private.current_user_profile_role()='admin');

comment on table public.creator_promo_materials is 'Admin-managed images/videos and suggested copy creators must use for their one-time public AdBridge verification promotion.';