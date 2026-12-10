"use client";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabase";

const money=(v:number)=>"₦"+Number(v||0).toLocaleString("en-NG",{maximumFractionDigits:2});
const pretty=(v:string|null|undefined)=>(v||"Not specified").replaceAll("_"," ");
const due=(v:string|null|undefined)=>!!v&&new Date(v).getTime()<=Date.now();
const countryNames=new Intl.DisplayNames(["en"],{type:"region"});

export default function AdminCampaigns(){
  const [campaigns,setCampaigns]=useState<any[]>([]);
  const [filter,setFilter]=useState("all");
  const [query,setQuery]=useState("");
  const [loading,setLoading]=useState(true);
  const [selected,setSelected]=useState<any|null>(null);
  const [assets,setAssets]=useState<any[]>([]);
  const [destinations,setDestinations]=useState<any[]>([]);
  const [deliveryPlatforms,setDeliveryPlatforms]=useState<any[]>([]);
  const [deliveryFormats,setDeliveryFormats]=useState<any[]>([]);
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState("");
  const [error,setError]=useState("");
  const [reviewDecision,setReviewDecision]=useState("");
  const [reviewReason,setReviewReason]=useState("");
  const [correction,setCorrection]=useState("");
  const [stopQuote,setStopQuote]=useState<any|null>(null);

  async function load(){
    if(!supabase){setError("AdBridge database is not connected.");setLoading(false);return;}
    setLoading(true);setError("");
    const {data,error:e}=await supabase.from("campaigns").select("id,advertiser_id,name,goal,instructions,platform,payment_method,payment_rate,max_budget,desired_results,status,funded_amount,platform_commission_rate,platform_fee_amount,net_delivery_budget,admin_review_status,review_reason,correction_required,reviewed_at,approved_at,scheduled_launch_at,created_at,updated_at,target_country").order("created_at",{ascending:false});
    if(e){setError("Could not load campaigns. Refresh and try again.");setLoading(false);return;}
    setCampaigns(data||[]);setLoading(false);
  }
  useEffect(()=>{void load();},[]);

  const filtered=useMemo(()=>campaigns.filter(c=>(filter==="all"||c.status===filter)&&((c.name||"").toLowerCase().includes(query.toLowerCase())||(c.goal||"").toLowerCase().includes(query.toLowerCase())||(c.platform||"").toLowerCase().includes(query.toLowerCase())||(c.payment_method||"").toLowerCase().includes(query.toLowerCase())||(c.target_country||"").toLowerCase().includes(query.toLowerCase())||c.id.includes(query))),[campaigns,filter,query]);
  const totalBudget=campaigns.reduce((a,c)=>a+Number(c.max_budget||0),0);
  const funded=campaigns.reduce((a,c)=>a+Number(c.funded_amount||0),0);
  const commission=campaigns.reduce((a,c)=>a+Number(c.platform_fee_amount||0),0);
  const netDelivery=campaigns.reduce((a,c)=>a+Number(c.net_delivery_budget||0),0);
  const active=campaigns.filter(c=>c.status==="active").length;
  const paused=campaigns.filter(c=>c.status==="paused").length;
  const pendingReview=campaigns.filter(c=>c.status==="funded"&&c.admin_review_status==="pending").length;
  const scheduled=campaigns.filter(c=>c.admin_review_status==="approved"&&c.status==="funded").length;

  async function selectCampaign(c:any){
    setSelected(c);setAssets([]);setDestinations([]);setDeliveryPlatforms([]);setDeliveryFormats([]);setError("");setMessage("");setReviewReason("");setCorrection("");setReviewDecision("");
    if(!supabase)return;
    const [a,u,p,f]=await Promise.all([
      supabase.from("campaign_assets").select("id,asset_type,asset_url,created_at").eq("campaign_id",c.id).order("created_at",{ascending:false}),
      supabase.from("campaign_destination_urls").select("id,target_url,created_at").eq("campaign_id",c.id).order("created_at",{ascending:false}),
      supabase.from("campaign_platforms").select("platform,enabled").eq("campaign_id",c.id).eq("enabled",true),
      supabase.from("campaign_formats").select("format,status,requirements").eq("campaign_id",c.id)
    ]);
    setAssets(a.data||[]);setDestinations(u.data||[]);setDeliveryPlatforms(p.data||[]);setDeliveryFormats(f.data||[]);
    if(a.error||u.error||p.error||f.error)setError("Some media, destination or delivery settings could not be loaded. Check the campaign records.");
  }

  async function setStatus(status:string){
    if(!supabase||!selected)return;
    if(status==="active"&&(Number(selected.funded_amount||0)<Number(selected.max_budget||0)||Number(selected.net_delivery_budget||0)<=0||selected.admin_review_status!=="approved"||!due(selected.scheduled_launch_at))){
      setError("Activation requires full gross funding, positive net delivery budget, admin approval, and the 24-hour launch notice period.");
      return;
    }
    setBusy(true);setError("");setMessage("");
    const {error:e}=await supabase.rpc("set_campaign_status",{p_campaign_id:selected.id,p_status:status});
    if(e)setError(e.message||"Could not update campaign status.");
    else{setMessage("Campaign status updated.");setSelected({...selected,status});setCampaigns(prev=>prev.map(c=>c.id===selected.id?{...c,status}:c));}
    setBusy(false);
  }

  async function reviewCampaign(decision:"approve"|"reject"){
    if(!supabase||!selected)return;
    if(decision==="reject"&&(!reviewReason.trim()||!correction.trim())){setError("Provide a specific rejection reason and the correction required.");return;}
    setBusy(true);setError("");setMessage("");
    const {data,error:e}=await supabase.rpc("admin_review_campaign",{p_campaign_id:selected.id,p_decision:decision,p_reason:decision==="reject"?reviewReason.trim():null,p_correction:decision==="reject"?correction.trim():null});
    if(e||!data?.ok){setError(e?.message||"Campaign review failed.");setBusy(false);return;}
    let reviewMessage=decision==="approve"?"Campaign approved. It is scheduled to launch after the 24-hour notice period.":"Campaign rejected. The correction request has been sent.";
    if(decision==="reject"&&data.refund_payment_id){
      const {data:refundResult,error:refundError}=await supabase.functions.invoke("process-campaign-refund",{body:{refund_payment_id:data.refund_payment_id}});
      const states=(refundResult?.attempts||[]).map((a:any)=>a.status||"unknown");
      reviewMessage=refundError||!refundResult?.ok?"Campaign rejected. Full refund including commission is saved for admin settlement.":states.length===0?"Campaign rejected. Refund request is saved for manual settlement.":states.every((s:string)=>s==="processed")?"Campaign rejected. Paystack confirms full refund processing.":states.some((s:string)=>["failed","manual_review","needs-attention"].includes(s))?"Campaign rejected. Refund requires administrator review.":"Campaign rejected. Full refund including commission is awaiting Paystack processing.";
    }
    setMessage(reviewMessage);
    setSelected({...selected,status:data.status,admin_review_status:decision==="approve"?"approved":"rejected",review_reason:decision==="reject"?reviewReason.trim():null,correction_required:decision==="reject"?correction.trim():null,approved_at:decision==="approve"?new Date().toISOString():null,scheduled_launch_at:data.scheduled_launch_at||null});
    setReviewDecision("");setReviewReason("");setCorrection("");await load();setBusy(false);
  }

  async function openStopQuote(action:"paused"|"closed"){
    if(!supabase||!selected)return;
    setBusy(true);setError("");
    const {data,error:e}=await supabase.rpc("get_campaign_stop_quote",{p_campaign_id:selected.id,p_action:action});
    if(e||!data?.ok)setError(e?.message||"Could not calculate campaign stop quote.");
    else setStopQuote({...data,campaignId:selected.id,campaignName:selected.name,action});
    setBusy(false);
  }

  async function confirmStop(){
    if(!supabase||!selected||!stopQuote)return;
    setBusy(true);setError("");
    const {data,error:e}=await supabase.rpc("confirm_campaign_stop",{p_campaign_id:selected.id,p_action:stopQuote.action});
    if(e||!data?.ok){setError(e?.message||"Could not confirm campaign stop.");setBusy(false);return;}
    let closeMessage=stopQuote.action==="paused"?"Campaign paused. Unspent delivery funds remain reserved.":"Campaign closed.";
    if(stopQuote.action==="closed"&&Number(data.refund_amount||0)>0&&data.refund_payment_id){
      const {data:refundResult,error:refundError}=await supabase.functions.invoke("process-campaign-refund",{body:{refund_payment_id:data.refund_payment_id}});
      const states=(refundResult?.attempts||[]).map((a:any)=>a.status||"unknown");
      closeMessage=refundError||!refundResult?.ok?"Campaign closed. Refund is saved for admin settlement.":states.length===0?"Campaign closed. Refund is saved for manual settlement.":states.every((s:string)=>s==="processed")?"Campaign closed. Paystack confirms refund processing.":states.some((s:string)=>["failed","manual_review","needs-attention"].includes(s))?"Campaign closed. Refund needs administrator review.":"Campaign closed. Paystack refund is awaiting provider processing.";
    }
    setMessage(closeMessage);setSelected({...selected,status:data.status});setStopQuote(null);await load();setBusy(false);
  }

  return <main className="formPage">
    <Link href="/admin" className="back">← Admin</Link>
    <div className="formCard wide">
      <span className="eyebrow">ADMIN · CAMPAIGNS</span><h1>Campaign <em>control.</em></h1>
      <p>Review campaign creative, media and destinations. Approvals launch after a 24-hour notice period; rejections include a reason, correction and full pre-distribution refund.</p>
      <div className="statsGrid">
        <div><b>Active</b><strong>{active}</strong></div><div><b>Paused</b><strong>{paused}</strong></div><div><b>Pending review</b><strong>{pendingReview}</strong></div><div><b>Scheduled</b><strong>{scheduled}</strong></div><div><b>Total</b><strong>{campaigns.length}</strong></div><div><b>Gross budget</b><strong>{money(totalBudget)}</strong></div><div><b>Commission</b><strong>{money(commission)}</strong></div><div><b>Net delivery</b><strong>{money(netDelivery)}</strong></div><div><b>Funded gross</b><strong>{money(funded)}</strong></div>
      </div>
      <div className="choiceRow"><input className="textInput" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search campaign, goal, platform or ID"/><button className="secondary" type="button" onClick={()=>void load()} disabled={loading||busy}>Refresh campaigns</button></div>
      <div className="choices compact">{["all","draft","funded","active","paused","closed","cancelled"].map(x=><button key={x} className={filter===x?"selected":""} onClick={()=>setFilter(x)}>{x}</button>)}</div>
      {message&&<div className="successBox" role="status">✓ {message}</div>}{error&&<div className="successBox" role="alert">{error}</div>}
      {loading?<div className="successBox">Loading campaigns…</div>:<div className="opps">{filtered.map(c=>{const pct=c.max_budget?Math.min(100,Number(c.funded_amount||0)/Number(c.max_budget)*100):0;return <article key={c.id}><b>{String(c.status||"").toUpperCase()} · {String(c.admin_review_status||"pending").toUpperCase()}</b><h3>{c.name||"Unnamed campaign"}</h3><p>{c.goal||"No goal"} · {c.platform||"Any platform"} · {c.payment_method||"Payment not set"} · Target country: {c.target_country ? countryNames.of(c.target_country)||c.target_country : "International"}</p><strong>Gross budget: {money(Number(c.max_budget||0))}</strong><p>Commission ({Number(c.platform_commission_rate||0)}%): {money(Number(c.platform_fee_amount||0))} · Net delivery: {money(Number(c.net_delivery_budget||0))}</p><p>Funded gross: {money(Number(c.funded_amount||0))} · Rate: {money(Number(c.payment_rate||0))} · Target: {c.desired_results||0}</p><div className="successBox">Funding: {pct.toFixed(0)}%</div>{c.admin_review_status==="approved"&&c.scheduled_launch_at&&<small>Scheduled launch: {new Date(c.scheduled_launch_at).toLocaleString()}</small>}<button className="secondary" onClick={()=>void selectCampaign(c)}>Manage campaign</button></article>})}{!filtered.length&&<div className="successBox">No campaigns match your search.</div>}</div>}
      {selected&&<div className="infoBox"><h2>{selected.name||"Campaign"}</h2><p>{selected.goal||"No goal"} · {selected.platform||"Any platform"} · Target country: {selected.target_country ? countryNames.of(selected.target_country)||selected.target_country : "International"}</p><p>Gross budget: {money(Number(selected.max_budget||0))} · Funded gross: {money(Number(selected.funded_amount||0))}</p><p>Commission ({Number(selected.platform_commission_rate||0)}%): {money(Number(selected.platform_fee_amount||0))} · Net delivery budget: {money(Number(selected.net_delivery_budget||0))}</p><p>Review: <b>{pretty(selected.admin_review_status)}</b> · Payment: {selected.payment_method||"Not set"} at {money(Number(selected.payment_rate||0))} · Target: {selected.desired_results||0}</p>{selected.scheduled_launch_at&&<p>Scheduled launch: {new Date(selected.scheduled_launch_at).toLocaleString()}</p>}{selected.review_reason&&<div className="infoBox"><b>Rejection reason</b><p>{selected.review_reason}</p><b>Correction required</b><p>{selected.correction_required}</p></div>}<p>{selected.instructions||"No creator instructions."}</p><p><b>Selected delivery platforms:</b> {deliveryPlatforms.map(x=>pretty(x.platform)).join(" · ")||selected.platform||"Not specified"}</p><p><b>Delivery formats:</b> {deliveryFormats.filter(x=>x.status==="ready").map(x=>pretty(x.format)).join(" · ")||"No ready formats recorded"}</p>
        <h3>Campaign media</h3>{assets.length?assets.map((a:any)=><div key={a.id} className="infoBox"><b>{a.asset_type||"Asset"}</b><p><Link href={a.asset_url} target="_blank" rel="noreferrer">Open asset ↗</Link></p>{/\.(jpe?g|png|webp)$/i.test(String(a.asset_url||"").split("?")[0])&&<img src={a.asset_url} alt="Campaign media" style={{maxWidth:"100%",borderRadius:10}}/>}{/\.mp4$/i.test(String(a.asset_url||"").split("?")[0])&&<video src={a.asset_url} controls style={{maxWidth:"100%",borderRadius:10}}/>}</div>):<small>No campaign assets submitted.</small>}
        <h3>Destination URLs</h3>{destinations.length?destinations.map((u:any)=><p key={u.id}><Link href={u.target_url} target="_blank" rel="noreferrer">{u.target_url} ↗</Link></p>):<small>No destination URLs submitted.</small>}
        {selected.status==="funded"&&selected.admin_review_status==="pending"&&<div className="infoBox"><h3>Review decision</h3><p>Approval schedules launch after a full 24-hour notice period. Rejection requires a reason and correction; funded campaigns with no delivery receive a full refund including commission.</p><div className="choices compact"><button className="primary" disabled={busy} onClick={()=>void reviewCampaign("approve")}>Approve · launch in 24 hours</button><button className="secondary" disabled={busy} onClick={()=>setReviewDecision("reject")}>Reject with correction</button></div></div>}
        {selected.admin_review_status==="approved"&&selected.scheduled_launch_at&&<div className="infoBox"><b>Approved and scheduled</b><p>{new Date(selected.scheduled_launch_at).toLocaleString()}</p>{due(selected.scheduled_launch_at)&&selected.status==="funded"&&<button className="primary" disabled={busy} onClick={()=>void setStatus("active")}>Activate now</button>}</div>}
        <div className="choices compact">{selected.status==="active"&&<button disabled={busy} onClick={()=>void openStopQuote("paused")}>Pause</button>}{["funded","paused","active"].includes(selected.status)&&<button disabled={busy} onClick={()=>void openStopQuote("closed")}>Close with refund review</button>}{selected.status==="paused"&&selected.admin_review_status==="approved"&&due(selected.scheduled_launch_at)&&Number(selected.net_delivery_budget||0)>0&&<button disabled={busy} onClick={()=>void setStatus("active")}>Resume</button>}</div>
        <div className="choices compact"><Link className="secondary" href={"/advertiser/campaigns/"+selected.id+"/edit"}>Edit campaign</Link><Link className="secondary" href={"/advertiser/results?campaign="+selected.id}>View results</Link><Link className="secondary" href={"/advertiser/review?campaign="+selected.id}>Review submissions</Link></div><button className="secondary" onClick={()=>setSelected(null)}>Close panel</button>
      </div>}
    </div>
    {reviewDecision==="reject"&&selected&&<div role="presentation" onMouseDown={e=>{if(e.target===e.currentTarget&&!busy)setReviewDecision("");}} style={{position:"fixed",inset:0,zIndex:1001,background:"rgba(12,18,32,.62)",display:"grid",placeItems:"center",padding:18}}><section role="dialog" aria-modal="true" aria-labelledby="review-reject-title" style={{width:"min(100%,540px)",maxHeight:"90vh",overflowY:"auto",background:"#fff",color:"#172033",borderRadius:18,padding:24}}><h2 id="review-reject-title">Reject campaign</h2><p>A funded campaign with no delivery will receive a full refund including commission. If creator work or verified delivery exists, use the closure-retention quote instead.</p><label>Specific rejection reason</label><textarea className="textInput" rows={4} value={reviewReason} onChange={e=>setReviewReason(e.target.value)} placeholder="Explain the policy, creative or destination issue…"/><label>Correction required</label><textarea className="textInput" rows={4} value={correction} onChange={e=>setCorrection(e.target.value)} placeholder="Tell the advertiser exactly what must be changed…"/><div className="choices compact"><button className="primary" disabled={busy||!reviewReason.trim()||!correction.trim()} onClick={()=>void reviewCampaign("reject")}>{busy?"Processing…":"Reject and request correction"}</button><button className="secondary" disabled={busy} onClick={()=>setReviewDecision("")}>Cancel</button></div></section></div>}
    {stopQuote&&<div role="presentation" onMouseDown={e=>{if(e.target===e.currentTarget&&!busy)setStopQuote(null);}} style={{position:"fixed",inset:0,zIndex:1000,background:"rgba(12,18,32,.62)",display:"grid",placeItems:"center",padding:18}}><section role="dialog" aria-modal="true" aria-labelledby="admin-stop-title" style={{width:"min(100%,540px)",maxHeight:"90vh",overflowY:"auto",background:"#fff",color:"#172033",borderRadius:18,padding:24,boxShadow:"0 24px 80px rgba(0,0,0,.25)"}}><span className="eyebrow">ADMIN · STOP REVIEW</span><h2 id="admin-stop-title">{stopQuote.action==="paused"?"Pause this campaign?":"Close this campaign?"}</h2><p><b>{stopQuote.campaignName}</b></p>{stopQuote.action==="paused"?<><p>{stopQuote.pause_explanation}</p><div className="statsGrid"><div><b>UNSPENT DELIVERY BALANCE</b><strong>{money(Number(stopQuote.unspent_balance||0))}</strong></div><div><b>PAUSE FEE</b><strong>{money(Number(stopQuote.fee_amount||0))}</strong></div></div><p>No refund or pause fee is applied. Delivery stops and funds remain reserved.</p></>:<><p>{stopQuote.refund_explanation}</p><div className="statsGrid"><div><b>GROSS FUNDING</b><strong>{money(Number(stopQuote.funded_amount||0))}</strong></div><div><b>VERIFIED DELIVERY</b><strong>{stopQuote.delivery_percent}%</strong></div><div><b>CREATOR PAYMENTS</b><strong>{money(Number(stopQuote.creator_payments_counted||0))}</strong></div><div><b>PLATFORM COMMISSION</b><strong>{money(Number(stopQuote.platform_fee_amount||0))}</strong></div><div><b>RETENTION TARGET</b><strong>{stopQuote.retention_percent}% · {money(Number(stopQuote.retention_amount||0))}</strong></div><div><b>COMMISSION REFUND</b><strong>{money(Number(stopQuote.commission_refund_amount||0))}</strong></div><div><b>ADDITIONAL RETENTION</b><strong>{money(Number(stopQuote.fee_amount||0))}</strong></div><div><b>ESTIMATED REFUND</b><strong>{money(Number(stopQuote.refund_amount||0))}</strong></div></div><p>Closing is permanent. Creator payouts and retained commission count toward the fixed retention tier; excess commission is returned in the refund.</p>{stopQuote.creator_payments_counted>stopQuote.retention_amount&&<div className="infoBox"><b>Creator payouts already exceed the retention target.</b><p>Those payouts cannot be reversed, so final retention can exceed the tier.</p></div>}</> }<div className="choices compact"><button className="primary" disabled={busy} onClick={()=>void confirmStop()}>{busy?"Processing…":stopQuote.action==="paused"?"Yes, pause":"Yes, close and request refund"}</button><button className="secondary" disabled={busy} onClick={()=>setStopQuote(null)}>No, keep campaign status</button></div></section></div>}
  </main>;
}
