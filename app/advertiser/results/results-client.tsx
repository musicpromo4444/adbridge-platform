"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { countryNameForCode } from "@/lib/countries";

type Campaign={id:string;name:string;goal:string;target_country:string|null;platform:string|null;max_budget:number|null;desired_results:number|null;payment_method:string|null;payment_rate:number|null;funded_amount:number|null;status:string};
type Submission={id:string;posted_url:string|null};
type Measurement={campaign_id:string;campaign_name:string;status:string;billing_model:string|null;payment_rate:number|null;submission_count:number;verified_submissions:number;verified_views:number;target_country_verified_views:number;metric_checks:number;metric_review:number;last_metric_check_at:string|null;clicks_raw:number;unique_clicks_raw:number;click_events:number;clicks_verified:number;clicks_review:number;clicks_blocked:number;conversions_raw:number;conversions_verified:number;conversions_review:number;conversions_blocked:number;publisher_events_raw:number;publisher_events_verified:number;publisher_events_review:number;publisher_events_blocked:number;publisher_impressions_raw:number;publisher_impressions_verified:number;publisher_video_views_raw:number;publisher_video_views_verified:number;publisher_clicks_raw:number;publisher_clicks_verified:number;publisher_installs_raw:number;publisher_installs_verified:number;publisher_conversions_raw:number;publisher_conversions_verified:number;confirmed_funding:number;payouts_released:number;payouts_held:number;open_fraud_flags:number};
const empty:Measurement={campaign_id:"",campaign_name:"",status:"",billing_model:null,payment_rate:null,submission_count:0,verified_submissions:0,verified_views:0,target_country_verified_views:0,metric_checks:0,metric_review:0,last_metric_check_at:null,clicks_raw:0,unique_clicks_raw:0,click_events:0,clicks_verified:0,clicks_review:0,clicks_blocked:0,conversions_raw:0,conversions_verified:0,conversions_review:0,conversions_blocked:0,publisher_events_raw:0,publisher_events_verified:0,publisher_events_review:0,publisher_events_blocked:0,publisher_impressions_raw:0,publisher_impressions_verified:0,publisher_video_views_raw:0,publisher_video_views_verified:0,publisher_clicks_raw:0,publisher_clicks_verified:0,publisher_installs_raw:0,publisher_installs_verified:0,publisher_conversions_raw:0,publisher_conversions_verified:0,confirmed_funding:0,payouts_released:0,payouts_held:0,open_fraud_flags:0};
const money=(n:number)=>"₦"+Number(n||0).toLocaleString("en-NG",{maximumFractionDigits:2});
const number=(n:number)=>Number(n||0).toLocaleString("en-NG");
const readable=(s:string|null)=>String(s||"Not specified").replaceAll("_"," ");
export default function Results(){
 const params=useSearchParams(),requested=params.get("campaign");
 const[campaigns,setCampaigns]=useState<Campaign[]>([]),[campaignId,setCampaignId]=useState(requested||"");
 const[summary,setSummary]=useState<Measurement>(empty),[refreshSubmissions,setRefreshSubmissions]=useState<Submission[]>([]);
 const[loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[message,setMessage]=useState(""),[error,setError]=useState("");
 async function load(preferred=requested||campaignId){
  if(!supabase){setError("AdBridge database is not connected.");setLoading(false);return}
  setLoading(true);setError("");
  try{
   const{data:{user},error:authError}=await supabase.auth.getUser();
   if(authError||!user){window.location.href="/login";return}
   const{data:owned,error:campaignError}=await supabase.from("campaigns").select("id,name,goal,target_country,platform,max_budget,desired_results,payment_method,payment_rate,funded_amount,status").eq("advertiser_id",user.id).order("created_at",{ascending:false});
   if(campaignError){setError("Campaign results could not be loaded.");return}
   const list=(owned||[]) as Campaign[];setCampaigns(list);const selected=list.find(c=>c.id===preferred)||list[0];
   if(!selected){setCampaignId("");setSummary(empty);setRefreshSubmissions([]);return}
   setCampaignId(selected.id);await loadFor(selected.id);
  }catch{
   setError("AdBridge could not be reached. Check your connection and refresh campaign results.");
   setSummary(empty);
  }finally{setLoading(false)}
 }
 async function loadFor(id:string){
  if(!supabase||!id)return;
  setLoading(true);setError("");
  try{
   const[measurement,submissions]=await Promise.all([
    supabase.rpc("get_campaign_measurement_summary",{p_campaign_id:id}),
    supabase.from("submissions").select("id,posted_url").eq("campaign_id",id)
   ]);
   if(measurement.error||submissions.error){setError("Verified campaign measurement could not be loaded completely. Please refresh.");return}
   setSummary((measurement.data||empty) as Measurement);setRefreshSubmissions((submissions.data||[]) as Submission[]);
  }catch{
   setError("AdBridge could not be reached. Verified campaign results could not be refreshed.");
  }finally{setLoading(false)}
 }

 useEffect(()=>{void load(requested||"")},[requested]);
 useEffect(()=>{
  if(!supabase||!campaignId)return;
  let channel:ReturnType<NonNullable<typeof supabase>["channel"]>|null=null;
  let disposed=false;
  void (async()=>{
   const{data:{user}}=await supabase.auth.getUser();if(!user||disposed)return;
   channel=supabase.channel(`campaign-results-${campaignId}-${user.id}`)
    .on("postgres_changes",{event:"*",schema:"public",table:"submissions",filter:`campaign_id=eq.${campaignId}`},()=>{void loadFor(campaignId)})
    .on("postgres_changes",{event:"*",schema:"public",table:"tracking_events",filter:`campaign_id=eq.${campaignId}`},()=>{void loadFor(campaignId)})
    .on("postgres_changes",{event:"*",schema:"public",table:"conversions",filter:`campaign_id=eq.${campaignId}`},()=>{void loadFor(campaignId)})
    .on("postgres_changes",{event:"*",schema:"public",table:"campaigns",filter:`advertiser_id=eq.${user.id}`},()=>{void loadFor(campaignId)})
    .on("postgres_changes",{event:"*",schema:"public",table:"campaign_payments"},()=>{void loadFor(campaignId)})
    .on("postgres_changes",{event:"*",schema:"public",table:"submission_metrics"},()=>{void loadFor(campaignId)})
    .on("postgres_changes",{event:"*",schema:"public",table:"metric_verifications"},()=>{void loadFor(campaignId)})
    .subscribe();
  })();
  return()=>{disposed=true;if(channel&&supabase)void supabase.removeChannel(channel)};
 },[campaignId]);
 async function refresh(){
  if(!supabase||!refreshSubmissions.length)return;
  setBusy(true);setMessage("");setError("");
  let requestedChecks=0,failed=0;
  try{
   for(const submission of refreshSubmissions){
    if(!submission.posted_url)continue;
    try{
     const{error:invokeError}=await supabase.functions.invoke("track-video-metrics",{body:{submission_id:submission.id}});
     if(invokeError)failed++;else requestedChecks++;
    }catch{failed++}
   }
   await loadFor(campaignId);
   setMessage(requestedChecks?"Requested fresh metric checks for "+requestedChecks+" published submission(s)."+(failed?" "+failed+" check(s) failed.":""):failed?"The metric refresh could not be requested.":"No published submissions were ready for refresh.");
  }catch{
   setError("AdBridge could not be reached. Metric refresh could not be completed.");
  }finally{setBusy(false)}
 }

 const selected=campaigns.find(c=>c.id===campaignId)||null;
 return <main className="formPage"><Link href="/advertiser" className="back">← Advertiser Dashboard</Link><div className="formCard wide">
 <span className="eyebrow">CAMPAIGN RESULTS · VERIFIED MEASUREMENT</span><h1>Measure your <em>campaign impact.</em></h1><p>Verified counts are separated from raw activity. Suspicious or unverified events do not appear as verified or payable delivery.</p>
 {campaigns.length>0&&<div className="formGrid"><div><label>Choose campaign</label><select className="textInput" value={campaignId} onChange={e=>{setCampaignId(e.target.value);setMessage("");void loadFor(e.target.value)}}>{campaigns.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></div></div>}
 {error&&<div className="errorBox" role="alert">{error}</div>}{loading&&<div className="successBox">Loading verified measurement…</div>}
 {!loading&&selected&&<>
 <p><b>{selected.name}</b> · {selected.platform||"Multiple platforms"} · Target country: {countryNameForCode(selected.target_country)} · {readable(selected.payment_method)}</p>
 <div className="choiceRow"><button className="secondary" type="button" disabled={loading||busy} onClick={()=>void loadFor(campaignId)}>Refresh campaign results</button></div><section className="statsGrid"><div><b>SOCIAL PLATFORM VIEWS (AGGREGATE)</b><strong>{number(summary.verified_views)}</strong><small>{summary.verified_submissions} provider-verified post(s), deduplicated by video; not country-segmented</small></div><div><b>TARGET-COUNTRY VERIFIED PLACEMENT VIEWS</b><strong>{number(summary.target_country_verified_views)}</strong><small>Website/app impressions and video views in the selected audience country</small></div><div><b>VERIFIED TRACKING CLICKS</b><strong>{number(summary.clicks_verified)}</strong><small>Low-risk, assessed clicks only</small></div><div><b>RAW LINK CLICKS</b><strong>{number(summary.clicks_raw)}</strong><small>May include activity under review</small></div><div><b>VERIFIED CONVERSIONS</b><strong>{number(summary.conversions_verified)}</strong><small>{summary.conversions_raw} approved postbacks recorded</small></div></section>
 <section className="quick"><h2>Verified website and app placement delivery</h2><div className="statsGrid"><div><b>VERIFIED IMPRESSIONS</b><strong>{number(summary.publisher_impressions_verified)}</strong><small>{number(summary.publisher_impressions_raw)} raw event(s)</small></div><div><b>VERIFIED VIDEO VIEWS</b><strong>{number(summary.publisher_video_views_verified)}</strong><small>{number(summary.publisher_video_views_raw)} raw event(s)</small></div><div><b>VERIFIED PLACEMENT CLICKS</b><strong>{number(summary.publisher_clicks_verified)}</strong><small>{number(summary.publisher_clicks_raw)} raw event(s)</small></div><div><b>VERIFIED INSTALLS</b><strong>{number(summary.publisher_installs_verified)}</strong><small>{number(summary.publisher_installs_raw)} raw event(s)</small></div><div><b>VERIFIED PLACEMENT CONVERSIONS</b><strong>{number(summary.publisher_conversions_verified)}</strong><small>{number(summary.publisher_conversions_raw)} raw event(s)</small></div></div></section>
 <section className="quick"><h2>Measurement health</h2><div className="statsGrid"><div><b>SUBMISSIONS</b><strong>{number(summary.submission_count)}</strong></div><div><b>VERIFIED SUBMISSIONS</b><strong>{number(summary.verified_submissions)}</strong></div><div><b>METRIC CHECKS</b><strong>{number(summary.metric_checks)}</strong></div><div><b>METRICS IN FRAUD REVIEW</b><strong>{number(summary.metric_review)}</strong></div><div><b>CLICK EVENTS REVIEW</b><strong>{number(summary.clicks_review)}</strong></div><div><b>BLOCKED CLICK EVENTS</b><strong>{number(summary.clicks_blocked)}</strong></div><div><b>CONVERSIONS REVIEW</b><strong>{number(summary.conversions_review)}</strong></div><div><b>BLOCKED CONVERSIONS</b><strong>{number(summary.conversions_blocked)}</strong></div><div><b>PLACEMENT EVENTS REVIEW</b><strong>{number(summary.publisher_events_review)}</strong></div><div><b>OPEN FRAUD FLAGS</b><strong>{number(summary.open_fraud_flags)}</strong></div></div><p>{summary.last_metric_check_at?"Last platform metric refresh: "+new Date(summary.last_metric_check_at).toLocaleString():"No platform metric refresh yet."}</p><button className="primary" disabled={busy||!refreshSubmissions.some(s=>!!s.posted_url)} onClick={refresh}>{busy?"Checking metrics…":"Check latest platform metrics"}</button>{message&&<div className="successBox">{message}</div>}</section>
 <section className="quick"><h2>Campaign budget</h2><p>{money(summary.confirmed_funding)} confirmed funding · {money(Number(selected.max_budget||0))} maximum budget</p><p>{money(Number(selected.payment_rate||0))} per {selected.payment_method==="cpm"||selected.payment_method==="views"?"1,000 views":selected.payment_method==="cpc"||selected.payment_method==="link_traffic"?"verified click":selected.payment_method==="cpi"?"install":selected.payment_method==="cpa"?"verified conversion":"approved delivery"}</p><div className="statsGrid"><div><b>RELEASED PAYOUTS</b><strong>{money(summary.payouts_released)}</strong></div><div><b>PAYMENTS HELD</b><strong>{money(summary.payouts_held)}</strong></div></div><Link href={"/advertiser/review?campaign="+selected.id}>View campaign review summary →</Link></section>
 </>}
 {!loading&&!selected&&<div className="notificationEmpty"><h2>No campaign results yet</h2><p>Create and fund a campaign to begin measuring delivery.</p><Link href="/advertiser/new">Create a campaign →</Link></div>}
 </div></main>
}
