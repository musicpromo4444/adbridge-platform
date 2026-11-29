import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
const cors={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS","Content-Type":"application/json","Cache-Control":"no-store"};
const json=(value:unknown,status=200)=>new Response(JSON.stringify(value),{status,headers:cors});
Deno.serve(async(req:Request)=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers:cors});
 if(req.method!=="POST")return json({error:"POST required"},405);
 const token=(req.headers.get("Authorization")||"").replace(/^Bearer\s+/i,"");
 const url=Deno.env.get("SUPABASE_URL")||"",anon=Deno.env.get("SUPABASE_ANON_KEY")||"",service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")||"",secret=Deno.env.get("PAYSTACK_SECRET_KEY")||"";
 if(!token||!url||!anon||!service)return json({error:"Server or authentication settings are not configured"},503);
 if(!secret)return json({error:"PAYSTACK_SECRET_KEY is not configured in Supabase Edge Function Secrets"},503);
 const userDb=createClient(url,anon,{global:{headers:{Authorization:"Bearer "+token}},auth:{persistSession:false,autoRefreshToken:false}});
 const{data:{user},error:authError}=await userDb.auth.getUser(token);
 if(authError||!user)return json({error:"Authentication failed"},401);
 const{data:profile}=await userDb.from("profiles").select("role").eq("id",user.id).maybeSingle();
 if(profile?.role!=="admin")return json({error:"Administrator access required"},403);
 const body=await req.json().catch(()=>({})),withdrawalId=String(body.withdrawal_id||"");
 if(!withdrawalId)return json({error:"withdrawal_id is required"},400);
 const{data:prepared,error:prepareError}=await userDb.rpc("admin_prepare_creator_paystack_transfer",{p_withdrawal_id:withdrawalId});
 if(prepareError)return json({error:prepareError.message||"Could not prepare Paystack transfer"},409);
 const reference=String(prepared?.reference||"");
 if(!reference)return json({error:"Transfer reference was not created"},500);
 const serviceDb=createClient(url,service,{auth:{persistSession:false,autoRefreshToken:false}});
 if(prepared.already_started){
  const verify=await fetch("https://api.paystack.co/transfer/verify/"+encodeURIComponent(reference),{headers:{Authorization:"Bearer "+secret}});
  const verified=await verify.json().catch(()=>({}));
  if(verify.ok&&verified.status&&verified.data){
   const transfer=verified.data,providerStatus=String(transfer.status||prepared.status||"pending").toLowerCase(),transferCode=transfer.transfer_code?String(transfer.transfer_code):null;
   if(providerStatus==="success"){
    await serviceDb.from("creator_withdrawals").update({paystack_transfer_status:"success",paystack_transfer_code:transferCode,paystack_transfer_error:null}).eq("id",withdrawalId).eq("paystack_transfer_reference",reference);
    const{error:markError}=await userDb.rpc("admin_update_creator_withdrawal",{p_withdrawal_id:withdrawalId,p_new_status:"paid",p_payment_reference:reference,p_payment_note:"Paystack transfer verified as successful. Transfer code: "+(transferCode||"not supplied")});
    if(markError){const{data:current}=await serviceDb.from("creator_withdrawals").select("status").eq("id",withdrawalId).maybeSingle();if(current?.status!=="paid")return json({ok:true,status:"success",reference,transfer_code:transferCode,needs_admin_reconciliation:true,message:"Paystack confirms success. Do not resend this transfer; reconcile its paid status in AdBridge."});}
    return json({ok:true,status:"paid",reference,transfer_code:transferCode,net_amount:prepared.net_amount});
   }
   if(["failed","reversed"].includes(providerStatus)){
    const reason=String(transfer.reason||"Paystack transfer failed");
    await serviceDb.from("creator_withdrawals").update({paystack_transfer_status:"failed",paystack_transfer_code:transferCode,paystack_transfer_error:reason}).eq("id",withdrawalId).eq("paystack_transfer_reference",reference);
    return json({ok:true,status:"failed",reference,transfer_code:transferCode,error:reason,message:"Paystack reports that the previous transfer failed. You can safely retry."});
   }
   await serviceDb.from("creator_withdrawals").update({paystack_transfer_status:"pending",paystack_transfer_code:transferCode,paystack_transfer_error:null}).eq("id",withdrawalId).eq("paystack_transfer_reference",reference);
   return json({ok:true,already_started:true,status:"pending",reference,transfer_code:transferCode,net_amount:prepared.net_amount,message:"Paystack still shows this transfer as pending. Do not send it again."});
  }
  return json({ok:true,already_started:true,status:prepared.status,reference,transfer_code:prepared.transfer_code||null,net_amount:prepared.net_amount,message:"This transfer was already initiated. Paystack could not verify it just now; check its reference in the Paystack dashboard before taking any further action."});
 }
 const{data:w,error:we}=await serviceDb.from("creator_withdrawals").select("id,creator_id,status,net_amount,fee_amount,paystack_transfer_reference,paystack_transfer_status").eq("id",withdrawalId).single();
 if(we||!w)return json({error:"Withdrawal record could not be loaded"},404);
 const{data:pm,error:pe}=await serviceDb.from("creator_payout_methods").select("payout_method,country_code,currency_code,account_holder,bank_name,account_number,routing_code").eq("user_id",w.creator_id).maybeSingle();
 if(pe||!pm){await serviceDb.from("creator_withdrawals").update({paystack_transfer_status:"failed",paystack_transfer_error:"Creator payout details are missing"}).eq("id",withdrawalId).eq("paystack_transfer_reference",reference);return json({error:"Creator payout details are missing"},409);}
 if(pm.payout_method!=="bank_transfer"||String(pm.country_code).toUpperCase()!=="NG"||String(pm.currency_code).toUpperCase()!=="NGN"){const reason="Paystack automatic transfers currently support Nigerian NGN bank accounts only. Use the manual international payout workflow for this destination.";await serviceDb.from("creator_withdrawals").update({paystack_transfer_status:"failed",paystack_transfer_error:reason}).eq("id",withdrawalId).eq("paystack_transfer_reference",reference);return json({error:reason},422);}
 if(!pm.account_holder||!pm.account_number||!pm.routing_code){const reason="The Creator must select a Nigerian bank and save the bank code, account holder and account number before transfer.";await serviceDb.from("creator_withdrawals").update({paystack_transfer_status:"failed",paystack_transfer_error:reason}).eq("id",withdrawalId).eq("paystack_transfer_reference",reference);return json({error:reason},422);}
 const accountNumber=String(pm.account_number).replace(/\\D/g,""),bankCode=String(pm.routing_code).trim();
 if(!/^\\d{10}$/.test(accountNumber)||!/^\\d+$/.test(bankCode)){const reason="The Nigerian bank account number must contain 10 digits and the selected Paystack bank code must be valid.";await serviceDb.from("creator_withdrawals").update({paystack_transfer_status:"failed",paystack_transfer_error:reason}).eq("id",withdrawalId).eq("paystack_transfer_reference",reference);return json({error:reason},422);}
 if(!Number.isFinite(Number(w.net_amount))||Number(w.net_amount)<=0){const reason="Net transfer amount is invalid";await serviceDb.from("creator_withdrawals").update({paystack_transfer_status:"failed",paystack_transfer_error:reason}).eq("id",withdrawalId).eq("paystack_transfer_reference",reference);return json({error:reason},422);}
 const resolveUrl=new URL("https://api.paystack.co/bank/resolve");
 resolveUrl.searchParams.set("account_number",accountNumber);
 resolveUrl.searchParams.set("bank_code",bankCode);
 let resolveResponse:Response;try{resolveResponse=await fetch(resolveUrl.toString(),{headers:{Authorization:"Bearer "+secret,Accept:"application/json"}})}catch{const reason="Could not reach Paystack to verify the bank account. Retry after checking the connection.";await serviceDb.from("creator_withdrawals").update({paystack_transfer_status:"failed",paystack_transfer_error:reason}).eq("id",withdrawalId).eq("paystack_transfer_reference",reference);return json({error:reason},502)}
 const resolvePayload=await resolveResponse.json().catch(()=>({}));
 if(!resolveResponse.ok||!resolvePayload.status||!resolvePayload.data?.account_name){
  const reason=String(resolvePayload.message||"Paystack could not verify the Nigerian bank account");
  await serviceDb.from("creator_withdrawals").update({paystack_transfer_status:"failed",paystack_transfer_error:reason}).eq("id",withdrawalId).eq("paystack_transfer_reference",reference);
  return json({error:reason},422);
 }
 const normalizeName=(value:string)=>value.toUpperCase().replace(/[^A-Z0-9]/g,"");
 const savedName=normalizeName(String(pm.account_holder)),resolvedName=normalizeName(String(resolvePayload.data.account_name));
 if(savedName!==resolvedName&&!resolvedName.includes(savedName)&&!savedName.includes(resolvedName)){
  const reason="The saved account holder name does not match the name returned by Paystack. Ask the Creator to correct their payout details before retrying.";
  await serviceDb.from("creator_withdrawals").update({paystack_transfer_status:"failed",paystack_transfer_error:reason}).eq("id",withdrawalId).eq("paystack_transfer_reference",reference);
  return json({error:reason,resolved_account_name:resolvePayload.data.account_name},422);
 }
 const recipientResponse=await fetch("https://api.paystack.co/transferrecipient",{method:"POST",headers:{Authorization:"Bearer "+secret,"Content-Type":"application/json"},body:JSON.stringify({type:"nuban",name:String(resolvePayload.data.account_name),account_number:accountNumber,bank_code:bankCode,currency:"NGN",description:"AdBridge Creator withdrawal "+withdrawalId})});
 const recipientPayload=await recipientResponse.json().catch(()=>({}));
 if(!recipientResponse.ok||!recipientPayload.status||!recipientPayload.data?.recipient_code){
  const reason=String(recipientPayload.message||"Paystack could not create a transfer recipient");
  await serviceDb.from("creator_withdrawals").update({paystack_transfer_status:"failed",paystack_transfer_error:reason}).eq("id",withdrawalId).eq("paystack_transfer_reference",reference);
  return json({error:reason},502);
 }
 let transferResponse:Response;try{transferResponse=await fetch("https://api.paystack.co/transfer",{method:"POST",headers:{Authorization:"Bearer "+secret,"Content-Type":"application/json"},body:JSON.stringify({source:"balance",amount:Math.round(Number(w.net_amount)*100),recipient:recipientPayload.data.recipient_code,reference,reason:"AdBridge Creator withdrawal "+withdrawalId})})}catch{return json({ok:true,status:"initiating",reference,message:"The Paystack transfer request timed out. Do not retry yet; verify this reference in Paystack first to avoid a duplicate payment."},200)}
 let transferPayload=await transferResponse.json().catch(()=>({}));
 let transferOk=transferResponse.ok&&!!transferPayload.status;
 if(!transferOk&&String(transferPayload.message||"").toLowerCase().includes("duplicate")){
  const verify=await fetch("https://api.paystack.co/transfer/verify/"+encodeURIComponent(reference),{headers:{Authorization:"Bearer "+secret}});
  const verified=await verify.json().catch(()=>({}));if(verify.ok&&verified.status&&verified.data){transferPayload=verified;transferOk=true;}
 }
 if(!transferOk&&String(transferPayload.message||"").toLowerCase().includes("duplicate"))return json({ok:true,status:"initiating",reference,message:"Paystack reported this reference as a duplicate, but its transfer status could not be verified. Do not retry or send another payment; check this reference in the Paystack dashboard."});
 if(!transferOk){
  const reason=String(transferPayload.message||"Paystack transfer failed");
  await serviceDb.from("creator_withdrawals").update({paystack_transfer_status:"failed",paystack_transfer_error:reason}).eq("id",withdrawalId).eq("paystack_transfer_reference",reference);
  return json({error:reason},502);
 }
 const transfer=transferPayload.data||{},providerStatus=String(transfer.status||"pending").toLowerCase(),transferCode=transfer.transfer_code?String(transfer.transfer_code):null;
 const responseStatus=providerStatus==="success"?"success":["failed","reversed"].includes(providerStatus)?"failed":"pending";
 const{data:latest}=await serviceDb.from("creator_withdrawals").select("paystack_transfer_status").eq("id",withdrawalId).maybeSingle();
 const finalStatus=["success","failed"].includes(String(latest?.paystack_transfer_status||""))?String(latest?.paystack_transfer_status):responseStatus;
 await serviceDb.from("creator_withdrawals").update({paystack_transfer_status:finalStatus,paystack_transfer_code:transferCode,paystack_transfer_error:finalStatus==="failed"?String(transfer.reason||"Paystack transfer failed"):null}).eq("id",withdrawalId).eq("paystack_transfer_reference",reference);
 if(finalStatus==="failed")return json({ok:true,status:"failed",reference,transfer_code:transferCode,error:String(transfer.reason||"Paystack transfer failed"),message:"Paystack did not complete the transfer. Review the failure before retrying."});
 if(finalStatus==="success"){
  const{data:marked,error:markError}=await userDb.rpc("admin_update_creator_withdrawal",{p_withdrawal_id:withdrawalId,p_new_status:"paid",p_payment_reference:reference,p_payment_note:"Paystack transfer completed. Transfer code: "+(transferCode||"not supplied")});
  if(markError){const{data:current}=await serviceDb.from("creator_withdrawals").select("status").eq("id",withdrawalId).maybeSingle();if(current?.status==="paid")return json({ok:true,status:"paid",reference,transfer_code:transferCode,net_amount:w.net_amount});return json({ok:true,status:"success",reference,transfer_code:transferCode,needs_admin_reconciliation:true,message:"Paystack reports success, but AdBridge could not record the paid status. Do not resend this transfer; reconcile the withdrawal."},200);}
  return json({ok:true,status:"paid",reference,transfer_code:transferCode,net_amount:w.net_amount,withdrawal:marked});
 }
 return json({ok:true,status:finalStatus,reference,transfer_code:transferCode,net_amount:w.net_amount,message:"Transfer submitted. Await Paystack's final transfer webhook before marking it paid."});
});