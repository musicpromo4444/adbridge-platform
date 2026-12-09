"use client";
import Link from "next/link";
import{useCallback,useEffect,useState}from"react";
import{supabase}from"@/lib/supabase";
type Payment={id:string;amount:number|null;type:string|null;status:string|null;created_at:string;campaigns?:{name:string}[]|null};
type Withdrawal={id:string;amount:number;fee_amount:number;net_amount:number;status:string;created_at:string;paid_at:string|null;payment_reference:string|null};
type WithdrawalNotice={id:string;title:string;message:string;status:string;read_at:string|null;created_at:string};
type Summary={currency:string;onboarding_reward_usd:number;onboarding_reward_ngn:number;released_earnings:number;held_earnings:number;withdrawals_pending:number;withdrawals_approved:number;withdrawals_paid:number;withdrawals_rejected:number;available_balance:number;minimum_withdrawal_usd:number;minimum_withdrawal_ngn:number|null;usd_to_ngn_rate:number|null;withdrawal_fee_paid_by:string;withdrawal_fee_usd:number;withdrawal_fee_ngn:number|null};
export default function Earnings(){
 const[payments,setPayments]=useState<Payment[]>([]),[withdrawals,setWithdrawals]=useState<Withdrawal[]>([]),[notices,setNotices]=useState<WithdrawalNotice[]>([]);
 const[summary,setSummary]=useState<Summary|null>(null),[amount,setAmount]=useState(""),[message,setMessage]=useState(""),[loading,setLoading]=useState(true),[refreshing,setRefreshing]=useState(false),[busy,setBusy]=useState(false);
 const load=useCallback(async(initial=false)=>{
  if(!supabase){setMessage("AdBridge database is not connected.");setLoading(false);setRefreshing(false);return}
  if(initial)setLoading(true);else setRefreshing(true);setMessage("");
  const{data:{user},error:authError}=await supabase.auth.getUser();if(authError||!user){location.href="/login";return}
  const{data:profile,error:profileError}=await supabase.from("profiles").select("role,verified").eq("id",user.id).maybeSingle();
  if(profileError){setMessage("We couldn't verify your Creator account. Please refresh and try again.");setLoading(false);setRefreshing(false);return}
  if(profile?.role!=="creator"){location.href=profile?.role==="advertiser"?"/advertiser":"/";return}
  if(!profile.verified){location.href="/creator/verification";return}
  const[p,w,s,n]=await Promise.all([
   supabase.from("campaign_payments").select("id,amount,type,status,created_at,campaigns(name)").eq("creator_id",user.id).order("created_at",{ascending:false}),
   supabase.from("creator_withdrawals").select("id,amount,fee_amount,net_amount,status,created_at,paid_at,payment_reference").eq("creator_id",user.id).order("created_at",{ascending:false}),
   supabase.rpc("get_creator_earnings_summary"),
   supabase.from("creator_withdrawal_notifications").select("id,title,message,status,read_at,created_at").eq("user_id",user.id).order("created_at",{ascending:false}).limit(20)
  ]);
  if(p.error||w.error||s.error)setMessage("Some earnings information could not be loaded. Refresh and try again.");
  if(!n.error)setNotices((n.data??[]) as WithdrawalNotice[]);
  setPayments((p.data??[]) as Payment[]);setWithdrawals((w.data??[]) as Withdrawal[]);
  if(!s.error)setSummary(s.data as Summary);setLoading(false);setRefreshing(false);
 },[]);
 useEffect(()=>{void load(true)},[load]);
 useEffect(()=>{
  let channel:ReturnType<NonNullable<typeof supabase>["channel"]>|null=null;let disposed=false;
  void(async()=>{if(!supabase)return;const{data:{user}}=await supabase.auth.getUser();if(!user||disposed)return;
   channel=supabase.channel(`creator-earnings-${user.id}`)
    .on("postgres_changes",{event:"*",schema:"public",table:"campaign_payments",filter:`creator_id=eq.${user.id}`},()=>{void load(false)})
    .on("postgres_changes",{event:"*",schema:"public",table:"creator_withdrawals",filter:`creator_id=eq.${user.id}`},()=>{void load(false)})
    .on("postgres_changes",{event:"*",schema:"public",table:"creator_withdrawal_notifications",filter:`user_id=eq.${user.id}`},()=>{void load(false)})
    .subscribe()
  })();return()=>{disposed=true;if(channel&&supabase)void supabase.removeChannel(channel)};
 },[load]);
 async function markNoticeRead(id:string){
  if(!supabase)return;
  const{error}=await supabase.rpc("mark_creator_withdrawal_notification_read",{p_notification_id:id});
  if(!error)setNotices(items=>items.map(item=>item.id===id?{...item,read_at:new Date().toISOString()}:item));
 }
 async function requestWithdrawal(){
  if(!supabase)return setMessage("Database connection is not ready.");
  const value=Number(amount);
  if(!Number.isFinite(value)||value<=0)return setMessage("Enter a valid positive withdrawal amount.");
  if(value>Number(summary?.available_balance||0))return setMessage("That amount is greater than your available balance.");
  setBusy(true);setMessage("");
  const{error}=await supabase.rpc("request_creator_withdrawal",{p_amount:value});
  setBusy(false);
  if(error){setMessage(error.message||"Your withdrawal request could not be submitted.");return}
  setAmount("");setMessage("Withdrawal request submitted for review.");setLoading(true);await load(true);
 }
 const money=(n:number)=>"₦"+Number(n||0).toLocaleString();
 return <main className="formPage"><Link href="/creator" className="back">← Creator Dashboard</Link><div className="formCard wide">
  <span className="eyebrow">YOUR EARNINGS</span><h1>Your work. Your <em>money.</em></h1><div className="choiceRow"><button type="button" className="secondary" onClick={()=>void load()} disabled={loading||refreshing||busy}>{refreshing?"Refreshing…":"Refresh earnings"}</button></div>
  {loading?<div className="successBox">Loading your earnings…</div>:<div className="statsGrid">
   <div><b>Available to withdraw</b><strong>{money(summary?.available_balance||0)}</strong></div>
   <div><b>Released earnings</b><strong>{money(summary?.released_earnings||0)}</strong></div>
   <div><b>Held for review</b><strong>{money(summary?.held_earnings||0)}</strong></div>
   <div><b>Already paid out</b><strong>{money(summary?.withdrawals_paid||0)}</strong></div>
  </div>}
  {!loading&&Number(summary?.onboarding_reward_usd||0)>0&&<div className="infoBox"><b>AdBridge welcome reward earned</b><strong>$1.00</strong><p>This one-time reward is recorded in your earnings and counts toward your normal withdrawal minimum. Its NGN value uses the current payout rate; it cannot be withdrawn separately.</p></div>}
  <div className="infoBox"><b>Payout destination</b><p>Save or update the bank or mobile-money account where AdBridge should send approved withdrawals.</p><Link href="/creator/payout-details">Manage payout details →</Link></div>
  <label>How much do you want to withdraw?</label><p className="muted">Minimum: ${summary?.minimum_withdrawal_usd||50} {summary?.minimum_withdrawal_ngn?`(about ${money(summary.minimum_withdrawal_ngn)})`:"· FX rate awaiting administrator setup"}. A flat $1 fee is deducted from each withdrawal. The NGN fee uses the exchange rate captured when you request it.</p><input className="textInput" type="number" min={summary?.minimum_withdrawal_ngn||1} step="0.01" value={amount} onChange={e=>setAmount(e.target.value)} placeholder="₦ 0" inputMode="decimal"/>{amount&&Number.isFinite(Number(amount))&&Number(amount)>0&&summary?.withdrawal_fee_ngn!=null&&<div className="infoBox"><b>Estimated withdrawal breakdown</b><p>Gross request: {money(Number(amount))}</p><p>Flat $1 fee: {money(summary.withdrawal_fee_ngn)}</p><strong>Estimated net payout: {money(Math.max(0,Number(amount)-summary.withdrawal_fee_ngn))}</strong></div>}
  <button className="primary" onClick={requestWithdrawal} disabled={busy||loading||!summary?.usd_to_ngn_rate}>{busy?"Submitting…":"Request withdrawal →"}</button>
  {message&&<div className="successBox">{message}</div>}
  <h2>Withdrawal updates</h2>{notices.length?<div className="opps">{notices.map(n=><article key={n.id}><b>{n.title}</b><p>{n.message}</p><small>{new Date(n.created_at).toLocaleString()} · {n.read_at?"Read":"Unread"}</small>{!n.read_at&&<button className="secondary" onClick={()=>void markNoticeRead(n.id)}>Mark as read</button>}</article>)}</div>:<div className="successBox">You have no withdrawal updates yet.</div>}
  <h2>Payment history</h2>{loading?<div className="successBox">Loading payments…</div>:payments.length?<div className="opps">{payments.map(p=><article key={p.id}><b>{(p.status||"pending").toUpperCase()}</b><h3>{p.campaigns?.[0]?.name||"Creator payment"}</h3><p>{(p.type||"payment").replaceAll("_"," ")} · {new Date(p.created_at).toLocaleDateString()}</p><strong>{money(Number(p.amount||0))}</strong></article>)}</div>:<div className="successBox">No payments yet.</div>}
  <h2>Withdrawal history</h2>{withdrawals.length?<div className="opps">{withdrawals.map(w=><article key={w.id}><b>{w.status.toUpperCase()}</b><h3>Gross request: {money(w.amount)}</h3><p>Flat $1 fee: {money(w.fee_amount)} · Net payout: {money(w.net_amount)}</p><small>{new Date(w.created_at).toLocaleString()}</small>{w.status==="paid"&&<div className="infoBox"><b>TRANSFER RECORDED</b>{w.paid_at&&<p>Paid at: {new Date(w.paid_at).toLocaleString()}</p>}{w.payment_reference&&<p>Transfer reference: {w.payment_reference}</p>}<small>Recorded by AdBridge administration; this display is not independent bank verification.</small></div>}</article>)}</div>:<div className="successBox">No withdrawal requests yet.</div>}
  <p><small>First successful withdrawal minimum: $50. Later withdrawals: $20 minimum. The USD/NGN rate is captured with each request; a flat $1 fee is deducted from each withdrawal and converted at the request-time FX rate. Requests are reviewed by AdBridge. A status of “paid” should only appear after the transfer has actually been completed.</small></p>
 </div></main>
}