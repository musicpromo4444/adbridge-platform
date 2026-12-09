do $migration$
begin
  execute replace(
    pg_get_functiondef('public.get_creator_measurement_summary()'::regprocedure),
    'private.current_user_profile_role() not in (''creator'',''publisher'')',
    'private.current_user_profile_role() <> ''creator'''
  );

  execute replace(
    pg_get_functiondef('public.submit_creator_campaign_work(uuid,text,text,text,text)'::regprocedure),
    'if v_user is null then raise exception ''Authentication required'' using errcode=''42501''; end if;',
    'if v_user is null then raise exception ''Authentication required'' using errcode=''42501''; end if; if not exists (select 1 from public.profiles where id = v_user and role = ''creator'') then raise exception ''Creator account required'' using errcode=''42501''; end if;'
  );

  execute replace(
    pg_get_functiondef('public.get_creator_payout_method()'::regprocedure),
    'Creator or publisher account required',
    'Creator account required'
  );

  execute replace(
    pg_get_functiondef('public.save_creator_payout_method(text,text,text,text,text,text,text,text,text,text,text)'::regprocedure),
    'Creator or publisher account required',
    'Creator account required'
  );

  execute replace(
    pg_get_functiondef('public.save_creator_payout_method(text,text,text,text,text,text,text,text,text,text,text,text,text)'::regprocedure),
    'Creator or publisher account required',
    'Creator account required'
  );
end;
$migration$;
