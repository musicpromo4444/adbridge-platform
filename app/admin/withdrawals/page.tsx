"use client";
import Link from "next/link";
import {useCallback,useEffect,useState} from "react";
import {supabase} from "@/lib/supabase";

type PayoutDetails={payout_method:string;country_code:string;currency_code:string;account_holder?:string|null;bank_name?:string|null;account_number?:string|null;routing_code?:string|null;swift_bic?:string|null;iban?:string|null;mobile_money_provider?:string|null;mobile_number?:string|null;wise_email?:string|null;paypal_email?:string|null};
type Withdrawal={id:string;creator_id:string;display_name?:string|null;account_role?:string|null;payout_details?:PayoutDetails|null;amount:number;fee_amount:number;fee_amount_usd:number;net_amount:number;amount_usd?:number|null;fx_rate_to_usd?:number|null;minimum_usd?:number|null;status:string;created_at:string;payment_reference?:string|null;payment_note?:string|null;paid_at?:string|null;paystack_transfer_reference?:string|null;paystack_transfer_code?:string|null;paystack_transfer_status?:string|null;paystack_transfer_attempt?:number;paystack_transfer_error?:string|null;}
type AuditEvent={id:string;actor_id:string|null;previous_status:string|null;new_status:string;amount:number;fee_amount:number;net_amount:number;created_at:string;payment_reference?:string|null;event_note?:string|null};
type Evidence={id:string;storage_path:string;file_name:string;content_type:string;size_bytes:number;created_at:string};
type Filter="pending"|"approved"|"paid"|"rejected"|"all";

export default function Withdrawals(){
 const [rows,setRows]=useState<Withdrawal[]>([]);
 const [filter,setFilter]=useState<Filter>("pending");
 const [events,setEvents]=useState<AuditEvent[]>([]);
 const [selected,setSelected]=useState("");
 const [loading,setLoading]=useState(true);
 const [busy,setBusy]=useState("");
 const [message,setMessage]=useState("");
 const [error,setError]=useState("");
 const [paymentReference,setPaymentReference]=useState<Record<string,string>>({});
 const [paymentNote,setPaymentNote]=useState<Record<string,string>>({});
 const [evidence,setEvidence]=useState<Record<string,Evidence[]>>({});
 const [evidenceBusy,setEvidenceBusy]=useState("");
 const [signedLinks,setSignedLinks]=useState<Record<string,string>>({});

 const load=useCallback(async()=>{
  if(!supabase){setError("Database connection is not ready.");setLoading(false);return}
  setLoading(true);setError("");
  const {data,error:e}=await supabase.rpc("admin_list_creator_withdrawals",{p_status:filter,p_limit:150});
  if(e){setError(e.message||"Could not load withdrawal requests.");setRows([])}
  else setRows((data?.withdrawals||[]) as Withdrawal[]);
  setLoading(false);
 },[filter]);
 useEffect(()=>{void load()},[load]);

 async function loadAudit(id:string){
  if(!supabase)return;
  setSelected(id);setEvents([]);
  const {data,error:e}=await supabase.rpc("admin_list_withdrawal_events",{p_withdrawal_id:id,p_limit:50});
  if(e){setError(e.message||"Could not load audit history.");return}
  setEvents((data?.events||[]) as AuditEvent[]);
 }
 async function loadEvidence(id:string){
  if(!supabase)return;
  setEvidenceBusy(id);
  const {data,error:e}=await supabase.rpc("admin_list_withdrawal_payment_evidence",{p_withdrawal_id:id});
  if(e){setError(e.message||"Could not load payment evidence.");setEvidenceBusy("");return}
  setEvidence(v=>({...v,[id]:(data?.evidence||[]) as Evidence[]}));setEvidenceBusy("");
 }
 async function uploadEvidence(id:string,file?:File){
  if(!supabase||!file)return;
  const allowed=["application/pdf","image/jpeg","image/png","image/webp"];
  if(!allowed.includes(file.type)){setError("Choose a PDF, JPG, PNG or WEBP receipt.");return}
  if(file.size<=0||file.size>5*1024*1024){setError("Evidence files must be 5 MB or smaller.");return}
  setEvidenceBusy(id);setError("");setMessage("");
  const safeName=file.name.replace(/[^a-zA-Z0-9._-]/g,"_").slice(-100)||"payment-proof";
  const path=id+"/"+crypto.randomUUID()+"-"+safeName;
  const {error:uploadError}=await supabase.storage.from("withdrawal-payment-evidence").upload(path,file,{contentType:file.type,upsert:false});
  if(uploadError){setError(uploadError.message||"Could not upload evidence.");setEvidenceBusy("");return}
  const {error:saveError}=await supabase.rpc("admin_add_withdrawal_payment_evidence",{p_withdrawal_id:id,p_storage_path:path,p_file_name:file.name,p_content_type:file.type,p_size_bytes:file.size});
  if(saveError){await supabase.storage.from("withdrawal-payment-evidence").remove([path]);setError(saveError.message||"Could not attach evidence to the withdrawal.");setEvidenceBusy("");return}
  setMessage("Payment evidence uploaded.");await loadEvidence(id);setEvidenceBusy("");
 }
 async function prepareEvidenceLink(item:Evidence){
  if(!supabase)return;
  const {data,error:e}=await supabase.storage.from("withdrawal-payment-evidence").createSignedUrl(item.storage_path,60);
  if(e||!data?.signedUrl){setError(e?.message||"Could not open evidence.");return}
  setSignedLinks(v=>({...v,[item.id]:data.signedUrl}));
 }
 async function payWithPaystack(id:string){
  if(!supabase)return;
  setBusy(id);setError("");setMessage("");
  const{data,error:e}=await supabase.functions.invoke("paystack-creator-payout",{body:{withdrawal_id:id}});
  if(e||data?.error){setError(data?.error||e?.message||"Paystack transfer could not be started.");setBusy("");await load();return}
  if(data?.status==="paid")setMessage("Paystack transfer completed and the withdrawal was marked paid.");
  else if(data?.already_started) setMessage(data?.message||("A Paystack transfer is already "+data.status+". Do not start another transfer."));
  else setMessage(data?.message||"Paystack transfer submitted. It will be marked paid only after Paystack confirms success.");
  await load();setBusy("");
 }
 async function update(id:string,status:"approved"|"rejected"|"paid"){
  if(!supabase)return;
  const reference=paymentReference[id]?.trim()||"";
  if(status==="paid"&&reference.length<3){setError("Enter the external transfer reference (at least 3 characters) before marking paid.");return}
  const promptText=status==="paid"?"Confirm that the external transfer has actually been completed. The reference will be saved in the audit trail.":"";
  if(promptText&&!window.confirm(promptText))return;
  setBusy(id);setError("");setMessage("");
  const {data,error:e}=await supabase.rpc("admin_update_creator_withdrawal",{p_withdrawal_id:id,p_new_status:status,p_payment_reference:status==="paid"?reference:null,p_payment_note:status==="paid"?(paymentNote[id]?.trim()||null):null});
  if(e){setError(e.message||"Could not update this withdrawal.");setBusy("") ;return}
  setMessage("Withdrawal status changed to "+status+".");
  await load();
  if(selected===id)await loadAudit(id);
  setBusy("");
 }
 const money=(n:number)=>"₦"+Number(n||0).toLocaleString();
 return <main className="formPage">
  <Link href="/admin" className="back">← Admin</Link>
  <div className="formCard wide">
   <span className="eyebrow">ADMIN · WITHDRAWAL CONTROL</span>
   <h1>Creator <em>withdrawals.</em></h1>
   <p>Review Creator requests through protected admin actions. Approve or reject pending requests; mark an approved request paid only after the actual transfer is complete.</p>
   <div className="choiceRow">{(["pending","approved","paid","rejected","all"] as Filter[]).map(x=><button key={x} className={filter===x?"primary":"secondary"} onClick={()=>setFilter(x)}>{x[0].toUpperCase()+x.slice(1)}</button>)}</div>
   {error&&<div className="successBox">{error}</div>}{message&&<div className="successBox">✓ {message}</div>}
   {loading?<div className="successBox">Loading withdrawal requests…</div>:rows.length?<div className="opps">{rows.map(r=><article key={r.id}>
    <b>{r.status.toUpperCase()}</b><h3>Gross request: {money(r.amount)}</h3><p>Flat $1 fee: {money(r.fee_amount)} · Net transfer: <b>{money(r.net_amount)}</b></p>{r.amount_usd!=null&&<p>Gross USD: ${Number(r.amount_usd).toFixed(2)} · Fee USD: ${Number(r.fee_amount_usd||0).toFixed(2)} · Net USD: ${(Number(r.amount_usd)-Number(r.fee_amount_usd||0)).toFixed(2)} · FX snapshot: {r.fx_rate_to_usd}</p>}
    <p>Creator: {r.display_name||r.creator_id}</p><small>{new Date(r.created_at).toLocaleString()} · Request {r.id}</small>{r.payout_details?<div className="infoBox"><b>PAYOUT DESTINATION · {r.payout_details.country_code} · {r.payout_details.currency_code}</b>{r.payout_details.payout_method==="bank_transfer"?<><p>Account holder: {r.payout_details.account_holder}</p><p>Bank: {r.payout_details.bank_name}</p><p>Account number: {r.payout_details.account_number}</p>{r.payout_details.routing_code&&<p>Routing / sort code: {r.payout_details.routing_code}</p>}{r.payout_details.swift_bic&&<p>SWIFT / BIC: {r.payout_details.swift_bic}</p>}{r.payout_details.iban&&<p>IBAN: {r.payout_details.iban}</p>}</>:r.payout_details.payout_method==="wise"?<p>Wise account email: {r.payout_details.wise_email}</p>:r.payout_details.payout_method==="paypal"?<p>PayPal account email: {r.payout_details.paypal_email}</p>:<><p>Provider: {r.payout_details.mobile_money_provider}</p><p>Mobile number: {r.payout_details.mobile_number}</p></>}<small>Private payout data · admin only</small></div>:<div className="successBox">No payout destination saved. Ask the user to add payout details before processing.</div>}
    {r.status==="approved"&&<div className="infoBox"><b>RECORD PAYMENT</b>{r.payout_details?.country_code==="NG"&&r.payout_details?.currency_code==="NGN"&&r.payout_details?.payout_method==="bank_transfer"&&<><p>Use Paystack for Nigerian NGN bank transfers. The transfer is protected against duplicate retries and is marked paid only after success is confirmed.</p><button className="primary" disabled={!!busy} onClick={()=>void payWithPaystack(r.id)}>{busy===r.id?"Sending…":"Pay with Paystack →"}</button></>}{r.paystack_transfer_status&&<p>Paystack status: {r.paystack_transfer_status.toUpperCase()} · Reference: {r.paystack_transfer_reference||"—"} {r.paystack_transfer_error&&" · "+r.paystack_transfer_error}</p>}<p>For international or unsupported destinations, send the net amount in the saved payout currency using your bank, Wise or PayPal outside AdBridge. The USD net amount and captured FX are shown above; confirm the conversion for other currencies before sending. Enter the transfer reference only after the transfer succeeds.</p><label>Transfer reference / transaction ID *</label><input className="textInput" value={paymentReference[r.id]||""} onChange={e=>setPaymentReference(v=>({...v,[r.id]:e.target.value}))} placeholder="Bank reference, Wise ID or PayPal transaction ID"/><label>Admin note (optional)</label><input className="textInput" value={paymentNote[r.id]||""} onChange={e=>setPaymentNote(v=>({...v,[r.id]:e.target.value}))} placeholder="Optional payment note"/></div>}
    {r.status==="paid"&&<div className="infoBox"><b>PAYMENT RECORDED</b><p>Net amount paid: {money(r.net_amount)}</p><p>Reference: {r.payment_reference||"Not available"}</p>{r.paid_at&&<p>Paid at: {new Date(r.paid_at).toLocaleString()}</p>}{r.payment_note&&<p>Note: {r.payment_note}</p>}</div>}
    <div className="infoBox"><b>PAYMENT EVIDENCE</b><p>Upload a bank receipt, Wise confirmation or PayPal proof. PDF, JPG, PNG and WEBP files up to 5 MB are accepted. Files are private and admin-only.</p><input type="file" accept=".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp" disabled={evidenceBusy===r.id} onChange={e=>{const file=e.target.files?.[0];void uploadEvidence(r.id,file);e.currentTarget.value="";}}/><div className="choiceRow"><button className="secondary" disabled={evidenceBusy===r.id} onClick={()=>void loadEvidence(r.id)}>{evidenceBusy===r.id?"Loading…":"View attached evidence"}</button></div>{(evidence[r.id]||[]).map(item=><p key={item.id}>{item.file_name} · {(item.size_bytes/1024).toFixed(0)} KB · {new Date(item.created_at).toLocaleString()} {signedLinks[item.id]?<a href={signedLinks[item.id]} target="_blank" rel="noreferrer">Open secure file</a>:<button className="secondary" onClick={()=>void prepareEvidenceLink(item)}>Prepare secure link</button>}</p>)}</div>
    <div className="choiceRow">
     <button className="secondary" onClick={()=>void loadAudit(r.id)}>Audit history</button>
     {r.status==="pending"&&<><button className="primary" disabled={!!busy} onClick={()=>void update(r.id,"approved")}>{busy===r.id?"Saving…":"Approve"}</button><button className="secondary" disabled={!!busy} onClick={()=>void update(r.id,"rejected")}>Reject</button></>}
     {r.status==="approved"&&!(r.payout_details?.payout_method==="bank_transfer"&&r.payout_details?.country_code?.toUpperCase()==="NG"&&r.payout_details?.currency_code?.toUpperCase()==="NGN")&&<button className="primary" disabled={!!busy} onClick={()=>void update(r.id,"paid")}>{busy===r.id?"Saving…":"Mark paid"}</button>}
    </div>
    {selected===r.id&&<div className="infoBox"><b>STATUS AUDIT TRAIL</b>{events.length?events.map(ev=><p key={ev.id}>{ev.previous_status||"created"} → {ev.new_status} · Gross {money(ev.amount)} · Fee {money(ev.fee_amount)} · Net {money(ev.net_amount)} · {new Date(ev.created_at).toLocaleString()} · Actor: {ev.actor_id||"system"}{ev.payment_reference&&<><br/>Reference: {ev.payment_reference}</>}{ev.event_note&&<><br/>Note: {ev.event_note}</>}</p>):<small>No status changes have been recorded yet.</small>}</div>}
   </article>)}</div>:<div className="successBox">No {filter==="all"?"":filter+" "}withdrawal requests.</div>}
  </div>
 </main>
}