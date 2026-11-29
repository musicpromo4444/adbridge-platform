create or replace function private.guard_publisher_campaign_application_status()
returns trigger language plpgsql set search_path to ''
as $function$
declare v_role text;
begin
 if auth.uid() is null then raise exception 'Authentication required' using errcode='42501';end if;
 v_role:=private.current_user_profile_role();
 if tg_op='INSERT' then
  if v_role not in ('creator','publisher') or new.publisher_id<>auth.uid() then
   raise exception 'Only the owning Creator may submit a website or app placement application' using errcode='42501';
  end if;
  new.status:='applied';new.applied_at:=now();new.approved_at:=null;new.completed_at:=null;new.channel_id:=null;
  return new;
 end if;
 if tg_op='UPDATE' then
  if v_role in ('creator','publisher') then raise exception 'Creators cannot change placement review or delivery state' using errcode='42501';end if;
  if v_role='advertiser' then
   if not exists(select 1 from public.campaigns c where c.id=old.campaign_id and c.advertiser_id=auth.uid()) then raise exception 'Not authorized to review this application' using errcode='42501';end if;
   if new.id is distinct from old.id or new.campaign_id is distinct from old.campaign_id or new.publisher_id is distinct from old.publisher_id
    or new.channel_id is distinct from old.channel_id or new.selected_property_id is distinct from old.selected_property_id
    or new.selected_platform is distinct from old.selected_platform or new.selected_format is distinct from old.selected_format then
    raise exception 'Advertisers may only update the application decision' using errcode='42501';
   end if;
   if new.status not in ('approved','rejected','changes_requested') then raise exception 'Invalid application decision' using errcode='22023';end if;
   new.applied_at:=old.applied_at;new.completed_at:=old.completed_at;
   if new.status='approved' then new.approved_at:=case when old.status='approved' then old.approved_at else now() end;else new.approved_at:=null;end if;
   return new;
  end if;
  if v_role='admin' then
   if new.status='approved' then new.approved_at:=case when old.status='approved' then old.approved_at else now() end;
   elsif new.status in ('rejected','changes_requested','applied') then new.approved_at:=null;end if;
   return new;
  end if;
  raise exception 'Not authorized to update Creator placement applications' using errcode='42501';
 end if;
 return new;
end;
$function$;

create or replace function public.admin_set_profile_role(p_user_id uuid,p_role text)
returns jsonb language plpgsql security definer set search_path to 'public','private','pg_temp'
as $function$
begin
 if private.current_user_profile_role()<>'admin' then raise exception 'administrator access required' using errcode='42501';end if;
 if p_role not in ('creator','advertiser') then raise exception 'only Creator and Advertiser account types are supported' using errcode='22023';end if;
 update public.profiles set role=p_role,verified=case when p_role='creator' then verified else false end where id=p_user_id;
 if not found then raise exception 'profile not found' using errcode='P0002';end if;
 return jsonb_build_object('ok',true,'user_id',p_user_id,'role',p_role);
end;
$function$;