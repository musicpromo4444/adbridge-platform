alter table public.creator_withdrawals
 add column if not exists paystack_transfer_reference text,
 add column if not exists paystack_transfer_code text,
 add column if not exists paystack_transfer_status text,
 add column if not exists paystack_transfer_attempt integer not null default 0,
 add column if not exists paystack_transfer_error text,
 add column if not exists paystack_transfer_requested_at timestamptz;
alter table public.creator_withdrawals drop constraint if exists creator_withdrawals_paystack_status_check;
alter table public.creator_withdrawals add constraint creator_withdrawals_paystack_status_check
 check(paystack_transfer_status is null or paystack_transfer_status in ('initiating','pending','success','failed'));
alter table public.creator_withdrawals drop constraint if exists creator_withdrawals_paystack_attempt_check;
alter table public.creator_withdrawals add constraint creator_withdrawals_paystack_attempt_check check(paystack_transfer_attempt>=0);
create unique index if not exists creator_withdrawals_paystack_reference_unique
 on public.creator_withdrawals(paystack_transfer_reference) where paystack_transfer_reference is not null;

create or replace function public.admin_prepare_creator_paystack_transfer(p_withdrawal_id uuid)
returns jsonb language plpgsql security definer set search_path to 'public','private','pg_temp'
as $function$
declare v public.creator_withdrawals%rowtype;v_attempt integer;v_reference text;
begin
 if private.current_user_profile_role()<>'admin' then raise exception 'administrator access required' using errcode='42501';end if;
 if p_withdrawal_id is null then raise exception 'withdrawal id is required' using errcode='22023';end if;
 select * into v from public.creator_withdrawals where id=p_withdrawal_id for update;
 if not found then raise exception 'withdrawal not found' using errcode='P0002';end if;
 if v.status<>'approved' then raise exception 'Only approved withdrawals can be sent through Paystack' using errcode='55000';end if;
 if v.paystack_transfer_status in ('pending','success') or (v.paystack_transfer_status='initiating' and v.paystack_transfer_requested_at>now()-interval '5 minutes') then
  return jsonb_build_object('ok',true,'already_started',true,'status',v.paystack_transfer_status,'reference',v.paystack_transfer_reference,'transfer_code',v.paystack_transfer_code,'net_amount',v.net_amount);
 end if;
 v_attempt:=coalesce(v.paystack_transfer_attempt,0)+1;
 v_reference:='adbridge_wd_'||replace(v.id::text,'-','')||'_'||v_attempt::text;
 update public.creator_withdrawals set paystack_transfer_attempt=v_attempt,paystack_transfer_reference=v_reference,
  paystack_transfer_status='initiating',paystack_transfer_error=null,paystack_transfer_requested_at=now()
 where id=v.id;
 return jsonb_build_object('ok',true,'already_started',false,'status','initiating','reference',v_reference,
  'attempt',v_attempt,'net_amount',v.net_amount,'fee_amount',v.fee_amount,'currency','NGN');
end;
$function$;
revoke all on function public.admin_prepare_creator_paystack_transfer(uuid) from public,anon;
grant execute on function public.admin_prepare_creator_paystack_transfer(uuid) to authenticated;

do $$
declare v_definition text;v_old text:='w.payment_reference,w.payment_note,w.paid_at,w.paid_by,p.display_name,p.role as account_role,';
v_new text:='w.payment_reference,w.payment_note,w.paid_at,w.paid_by,w.paystack_transfer_reference,w.paystack_transfer_code,w.paystack_transfer_status,w.paystack_transfer_attempt,w.paystack_transfer_error,w.paystack_transfer_requested_at,p.display_name,p.role as account_role,';
begin
 v_definition:=pg_get_functiondef('public.admin_list_creator_withdrawals(text,integer)'::regprocedure);
 if position(v_old in v_definition)=0 then raise exception 'Withdrawal list select marker not found';end if;
 execute replace(v_definition,v_old,v_new);
end $$;