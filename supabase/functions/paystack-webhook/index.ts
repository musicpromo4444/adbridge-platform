import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
const json=(v:unknown,status=200)=>new Response(JSON.stringify(v),{status,headers:{"Content-Type":"application/json","Cache-Control":"no-store"}});
function toHex(b:Uint8Array){return Array.from(b).map(x=>x.toString(16).padStart(2,"0")).join("");}
async function signature(secret:string,body:string){const key=await crypto.subtle.importKey("raw",new TextEncoder().encode(secret),{name:"HMAC",hash:"SHA-512"},false,["sign"]);return toHex(new Uint8Array(await crypto.subtle.sign("HMAC",key,new TextEncoder().encode(body))));}
function safeEqual(a:string,b:string){if(a.length!==b.length)return false;let d=0;for(let i=0;i<a.length;i++)d|=a.charCodeAt(i)^b.charCodeAt(i);return d===0;}
Deno.serve(async(req:Request)=>{
 if(req.method!=="POST")return json({error:"POST required"},405);
 const secret=Deno.env.get("PAYSTACK_SECRET_KEY")||"",url=Deno.env.get("SUPABASE_URL")||"",service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")||"";
 if(!secret||!url||!service)return json({error:"Webhook is not configured"},503);
 const raw=await req.text();if(raw.length>1000000)return json({error:"Payload too large"},413);
 const supplied=(req.headers.get("x-paystack-signature")||"").trim().toLowerCase();
 if(!supplied||!safeEqual(supplied,await signature(secret,raw)))return json({error:"Invalid webhook signature"},401);
 let event:any;try{event=JSON.parse(raw)}catch{return json({error:"Invalid JSON payload"},400)}
 const db=createClient(url,service,{auth:{persistSession:false,autoRefreshToken:false}});
 if(["refund.pending","refund.processing","refund.needs-attention","refund.failed","refund.processed"].includes(event.event)){
   const d=event.data||{};
   if(String(d.currency||"").toUpperCase()!=="NGN")return json({received:true,ignored:true,reason:"unsupported_refund_currency"});
   const reference=String(d.reference||d.refund_reference||"").trim();
   const transactionReference=String(d.transaction_reference||"").trim();
   const status=String(d.status||event.event.replace("refund.","")).toLowerCase();
   const mapped=status==="needs_attention"?"needs-attention":status;
   const providerRefundId=d.id?String(d.id):null;
   if(reference){
     const {data,error}=await db.rpc("paystack_reconcile_refund_webhook",{p_reference:reference,p_status:mapped,p_provider_refund_id:providerRefundId});
     if(error)return json({error:"Refund reconciliation failed"},500);
     if(data?.matched)return json({received:true,...data});
   }
   // Paystack's refund.pending example can contain a null refund_reference.
   // Fall back to the original transaction reference plus exact amount; the
   // database only reconciles when exactly one active allocation matches.
   const amountKobo=Number(d.amount);
   if(!transactionReference||!Number.isSafeInteger(amountKobo)||amountKobo<=0)return json({received:true,ignored:true,reason:"refund_reference_and_match_fields_missing"});
   const {data,error}=await db.rpc("paystack_reconcile_refund_webhook_by_transaction",{p_transaction_reference:transactionReference,p_amount_kobo:amountKobo,p_status:mapped,p_provider_refund_id:providerRefundId});
   if(error)return json({error:"Refund fallback reconciliation failed"},500);
   return json({received:true,...data});
 }
 if(event.event==="transfer.success"||event.event==="transfer.failed"){
  const transfer=event.data||{},reference=String(transfer.reference||"").trim();
  if(!reference)return json({received:true,ignored:true,reason:"transfer_reference_missing"});
  const{data:withdrawal,error:lookupError}=await db.from("creator_withdrawals").select("id,creator_id,status,net_amount,fee_amount,paystack_transfer_status").eq("paystack_transfer_reference",reference).maybeSingle();
  if(lookupError)return json({error:"Creator transfer lookup failed"},500);
  if(!withdrawal)return json({received:true,ignored:true,reason:"unknown_transfer_reference"});
  if(event.event==="transfer.success"){
   if(withdrawal.status==="approved"){
    const{error:updateError}=await db.from("creator_withdrawals").update({status:"paid",paystack_transfer_status:"success",paystack_transfer_code:transfer.transfer_code?String(transfer.transfer_code):null,payment_reference:reference,payment_note:"Paystack transfer completed. Transfer code: "+String(transfer.transfer_code||"not supplied"),paid_at:new Date().toISOString(),paid_by:null}).eq("id",withdrawal.id).eq("status","approved");
    if(updateError)return json({error:"Paystack transfer success could not be recorded"},500);
   }else{
    await db.from("creator_withdrawals").update({paystack_transfer_status:"success",paystack_transfer_code:transfer.transfer_code?String(transfer.transfer_code):null,paystack_transfer_error:null}).eq("id",withdrawal.id);
   }
   return json({received:true,transfer_recorded:true,withdrawal_id:withdrawal.id});
  }
  const reason=String(transfer.reason||transfer.message||"Paystack transfer failed");
  const{error:updateError}=await db.from("creator_withdrawals").update({paystack_transfer_status:"failed",paystack_transfer_code:transfer.transfer_code?String(transfer.transfer_code):null,paystack_transfer_error:reason}).eq("id",withdrawal.id).eq("status","approved");
  if(updateError)return json({error:"Paystack transfer failure could not be recorded"},500);
  if(withdrawal.paystack_transfer_status!=="failed")await db.from("notifications").insert({user_id:withdrawal.creator_id,title:"Withdrawal transfer delayed",body:"Paystack could not complete your bank transfer. Your withdrawal request remains approved and AdBridge will review the issue before retrying. "+reason,kind:"withdrawal",link:"/creator/earnings"});
  return json({received:true,transfer_failed:true,withdrawal_id:withdrawal.id});
 }
 if(event.event!=="charge.success")return json({received:true,ignored:true});
 const data=event.data||{},reference=String(data.reference||"").trim();
 if(!reference||String(data.status||"").toLowerCase()!=="success")return json({received:true,ignored:true});
 if(String(data.currency||"").toUpperCase()!=="NGN")return json({received:true,ignored:true,reason:"unsupported_currency"});
 const amount=Number(data.amount)/100;if(!Number.isFinite(amount)||amount<=0)return json({received:true,ignored:true,reason:"invalid_amount"});
 const {data:payment,error:paymentError}=await db.from("campaign_payments").select("campaign_id,status,provider").eq("provider","paystack").eq("provider_reference",reference).eq("type","funding").maybeSingle();
 if(paymentError)return json({error:"Payment lookup failed"},500);
 if(!payment)return json({received:true,ignored:true,reason:"unknown_reference"});
 if(!["pending","held"].includes(payment.status))return json({received:true,ignored:true,reason:"payment_not_pending"});
 const {data:confirmation,error:confirmationError}=await db.rpc("confirm_campaign_funding",{p_campaign_id:payment.campaign_id,p_provider_reference:reference,p_paid_amount:amount});
 if(confirmationError){if(confirmationError.code==="22023"||confirmationError.code==="55000")return json({received:true,confirmed:false,manual_review:true});return json({error:"Funding confirmation failed"},500);}
 return json({received:true,confirmed:true,...confirmation});
});