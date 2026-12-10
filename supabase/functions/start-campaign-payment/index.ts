import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
const cors={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS","Content-Type":"application/json"};
const json=(x:any,s=200)=>new Response(JSON.stringify(x),{status:s,headers:cors});
const round2=(v:number)=>Math.round((v+Number.EPSILON)*100)/100;
const quote=(gross:number,rate:number)=>{
 const percent=Math.max(0,Math.min(100,rate));
 const commission=round2(gross*percent/100);
 return {gross_amount:round2(gross),platform_commission_rate:percent,platform_fee_amount:commission,net_delivery_budget:round2(gross-commission)};
};
Deno.serve(async(req:Request)=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers:cors});
 if(req.method!=="POST")return json({error:"POST required"},405);
 const token=(req.headers.get("Authorization")||"").replace(/^Bearer\s+/i,"");
 if(!token)return json({error:"Authentication required"},401);
 const url=Deno.env.get("SUPABASE_URL")||"",service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")||"";
 if(!url||!service)return json({error:"Server credentials are not configured"},503);
 const db=createClient(url,service,{auth:{persistSession:false,autoRefreshToken:false}});
 const {data:{user},error:authError}=await db.auth.getUser(token);
 if(authError||!user)return json({error:"Authentication failed"},401);
 const body=await req.json().catch(()=>({}));
 const campaignId=String(body.campaign_id||"");
 if(!campaignId)return json({error:"campaign_id is required"},400);
 const {data:c,error:ce}=await db.from("campaigns").select("id,name,max_budget,advertiser_id,status,funded_amount,payment_method,platform_commission_rate,platform_fee_amount,net_delivery_budget").eq("id",campaignId).eq("advertiser_id",user.id).single();
 if(ce||!c)return json({error:"Campaign not found"},404);
 if(c.status!=="draft"||Number(c.funded_amount||0)>0)return json({error:"Only an unfunded draft campaign can start a new funding checkout."},409);
 const {data:creativeAssets,error:assetError}=await db.from("campaign_assets").select("id").eq("campaign_id",campaignId).not("asset_url","is",null).limit(1);
 if(assetError)return json({error:"Campaign creative media could not be checked."},500);
 if(!creativeAssets?.length)return json({error:"Upload at least one campaign image, video or PDF before funding."},422);
 const {data:destination,error:destinationError}=await db.from("campaign_destination_urls").select("target_url").eq("campaign_id",campaignId).maybeSingle();
 if(destinationError)return json({error:"Campaign destination URL could not be checked."},500);
 if(!destination?.target_url)return json({error:"Add a valid website, app or landing-page destination URL before funding."},422);
 const {data:targets,error:targetError}=await db.from("campaign_platforms").select("platform").eq("campaign_id",campaignId).eq("enabled",true);
 if(targetError)return json({error:"Campaign delivery platforms could not be loaded."},500);
 if((targets||[]).some((row:any)=>["website","web_app","android_app","ios_app","all"].includes(row.platform))&&!["cpm","views","cpc","cpi","cpa","link_traffic","actions"].includes(String(c.payment_method||"").toLowerCase())){
  return json({error:"Website and app placements require a performance payment model such as CPM, CPC, CPI or CPA. Edit the draft to use social platforms for fixed creator-work campaigns."},422);
 }
 if(["cpm","views","cpc","link_traffic","cpi","install","cpa","actions"].includes(String(c.payment_method||"").toLowerCase())&&(targets||[]).some((row:any)=>!["website","web_app","android_app","ios_app"].includes(row.platform))){
  return json({error:"Country-targeted performance campaigns require website or app placements because social platform metrics cannot verify viewer country. Edit the draft to remove social platforms or choose a fixed creator-work payment model."},422);
 }
 const gross=Number(c.max_budget||0);
 if(!Number.isFinite(gross)||gross<=0)return json({error:"Campaign maximum budget must be greater than zero before funding."},400);
 const {data:pendingPayment}=await db.from("campaign_payments").select("provider_reference,checkout_url,status").eq("campaign_id",campaignId).eq("type","funding").eq("status","pending").order("created_at",{ascending:false}).limit(1).maybeSingle();
 let rate:number;
 if(c.platform_commission_rate!==null&&c.platform_commission_rate!==undefined) rate=Number(c.platform_commission_rate);
 else {const {data:settings}=await db.from("platform_settings").select("platform_commission").eq("id",1).maybeSingle();rate=Number(settings?.platform_commission??10);}
 if(!Number.isFinite(rate))rate=10;
 rate=Math.max(0,Math.min(100,rate));
 const terms=quote(gross,rate);
 if(terms.net_delivery_budget<=0)return json({error:"This commission rate leaves no delivery budget. Lower the platform commission before funding."},422);
 const preview=body.preview===true;
 if(preview)return json({preview:true,...terms});
 if(body.expected_quote){
  const expected=body.expected_quote;
  const same=Number(expected.platform_commission_rate)===terms.platform_commission_rate&&Number(expected.platform_fee_amount)===terms.platform_fee_amount&&Number(expected.net_delivery_budget)===terms.net_delivery_budget&&Number(expected.gross_amount)===terms.gross_amount;
  if(!same)return json({terms_changed:true,...terms},409);
 }
 if(pendingPayment?.checkout_url&&pendingPayment.provider_reference){
  const {error:updateError}=await db.from("campaigns").update({platform_commission_rate:terms.platform_commission_rate,platform_fee_amount:terms.platform_fee_amount,net_delivery_budget:terms.net_delivery_budget}).eq("id",campaignId).eq("advertiser_id",user.id);
  if(updateError)return json({error:"Could not save funding terms for the existing checkout."},500);
  return json({authorization_url:pendingPayment.checkout_url,reference:pendingPayment.provider_reference,reused:true,...terms});
 }
 const secret=Deno.env.get("PAYSTACK_SECRET_KEY")||"";
 if(!secret)return json({error:"Paystack is not configured yet. Add PAYSTACK_SECRET_KEY to Supabase Edge Function Secrets."},503);
 const app=Deno.env.get("APP_URL")||"";
 if(!app)return json({error:"APP_URL is not configured."},503);
 const reference="adbridge_"+crypto.randomUUID().replaceAll("-","");
 const response=await fetch("https://api.paystack.co/transaction/initialize",{method:"POST",headers:{"Authorization":"Bearer "+secret,"Content-Type":"application/json"},body:JSON.stringify({email:user.email,amount:Math.round(gross*100),currency:"NGN",reference,callback_url:app+"/advertiser/fund/verify?campaign="+encodeURIComponent(campaignId)})});
 const provider=await response.json().catch(()=>({}));
 if(!response.ok||!provider.status||!provider.data?.authorization_url)return json({error:"Paystack could not initialize the payment."},502);
 const {error:snapshotError}=await db.from("campaigns").update({platform_commission_rate:terms.platform_commission_rate,platform_fee_amount:terms.platform_fee_amount,net_delivery_budget:terms.net_delivery_budget}).eq("id",campaignId).eq("advertiser_id",user.id);
 if(snapshotError)return json({error:"Checkout was initialized, but funding terms could not be saved. Do not complete checkout; contact support."},500);
 const {error:paymentError}=await db.from("campaign_payments").insert({campaign_id:campaignId,amount:gross,type:"funding",status:"pending",provider:"paystack",provider_reference:reference,checkout_url:provider.data.authorization_url});
 if(paymentError){
  const {data:existing}=await db.from("campaign_payments").select("provider_reference,checkout_url,status").eq("campaign_id",campaignId).eq("type","funding").eq("status","pending").order("created_at",{ascending:false}).limit(1).maybeSingle();
  if(existing?.checkout_url&&existing.provider_reference)return json({authorization_url:existing.checkout_url,reference:existing.provider_reference,reused:true,...terms});
  return json({error:"A funding checkout is already being created. Wait briefly and try again; do not open multiple payment sessions."},409);
 }
 return json({authorization_url:provider.data.authorization_url,reference,...terms});
});