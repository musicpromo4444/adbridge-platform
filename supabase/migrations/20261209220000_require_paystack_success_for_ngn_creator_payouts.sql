create or replace function public.admin_update_creator_withdrawal(
 p_withdrawal_id uuid,
 p_new_status text,
 p_payment_reference text default null,
 p_payment_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path to 'public','private','pg_temp'
as $function$
declare v public.creator_withdrawals%rowtype;
begin
 if private.current_user_profile_role()<>'admin' then
  raise exception 'administrator access required' using errcode='42501';
 end if;
 if p_withdrawal_id is null or p_new_status not in ('approved','rejected','paid') then
  raise exception 'valid withdrawal and target status required' using errcode='22023';
 end if;
 if p_new_status='paid' and (p_payment_reference is null or length(trim(p_payment_reference))<3) then
  raise exception 'Enter the external transfer reference before marking this withdrawal paid' using errcode='22023';
 end if;
 select * into v from public.creator_withdrawals where id=p_withdrawal_id for update;
 if not found then raise exception 'withdrawal not found' using errcode='P0002'; end if;
 if (v.status='pending' and p_new_status not in ('approved','rejected'))
    or (v.status='approved' and p_new_status<>'paid')
    or v.status in ('paid','rejected') then
  raise exception 'invalid withdrawal status transition' using errcode='55000';
 end if;
 if p_new_status='paid' and exists (
  select 1 from public.creator_payout_methods m
  where m.user_id=v.creator_id
    and m.payout_method='bank_transfer'
    and upper(coalesce(m.country_code,''))='NG'
    and upper(coalesce(m.currency_code,''))='NGN'
 ) and coalesce(v.paystack_transfer_status,'')<>'success' then
  raise exception 'Nigerian NGN bank withdrawals can only be marked paid after Paystack confirms transfer success' using errcode='55000';
 end if;
 if p_new_status='paid' and not exists(select 1 from public.creator_payout_methods m where m.user_id=v.creator_id) then
  raise exception 'A payout destination must be saved before marking a withdrawal paid' using errcode='55000';
 end if;
 update public.creator_withdrawals
 set status=p_new_status,
     payment_reference=case when p_new_status='paid' then trim(p_payment_reference) else payment_reference end,
     payment_note=case when p_new_status='paid' then nullif(trim(p_payment_note),'') else payment_note end,
     paid_at=case when p_new_status='paid' then now() else paid_at end,
     paid_by=case when p_new_status='paid' then auth.uid() else paid_by end
 where id=p_withdrawal_id;
 return jsonb_build_object('ok',true,'withdrawal_id',p_withdrawal_id,'previous_status',v.status,'status',p_new_status,'gross_amount',v.amount,'fee_amount',v.fee_amount,'net_amount',v.net_amount);
end;
$function$;