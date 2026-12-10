"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabase";
import NotificationBell from "@/components/NotificationBell";

type Job = {
  id: string;
  status: string;
  campaigns: { name: string; payment_rate: number | null; platform: string | null } | { name: string; payment_rate: number | null; platform: string | null }[] | null;
};
type CreatorProperty = { id:string; name:string; property_type:string; verified:boolean };
type PlacementApplication = { status:string };
type EarningsSummary = { available_balance:number; released_earnings:number; held_earnings:number; withdrawals_paid:number };
const first = <T,>(value:T|T[]|null|undefined):T|null => Array.isArray(value) ? value[0] ?? null : value ?? null;

const links = [
  {href:"/creator/campaigns",title:"Campaign marketplace",desc:"Discover and apply for creator campaigns",icon:"✦"},
  {href:"/creator/work",title:"My accepted work",desc:"Create, submit, track reviews and approvals",icon:"▤"},
  {href:"/creator/publishing",title:"Website & app placements",desc:"Add websites/apps and apply for compatible ad campaigns",icon:"↗"},
  {href:"/creator/publishing/applications",title:"Website & app applications",desc:"Track placement applications and properties",icon:"✓"},
  {href:"/creator/connections",title:"Social connections",desc:"Connect social accounts for supported verification",icon:"◎"},
  {href:"/creator/verification",title:"Creator verification",desc:"Submit your public AdBridge promotion post",icon:"◆"},
  {href:"/creator/analytics",title:"Analytics",desc:"Review verified views, clicks and results",icon:"▥"},
  {href:"/reports",title:"Reports",desc:"Export your verified performance and earnings",icon:"▤"},
  {href:"/creator/earnings",title:"Earnings & withdrawals",desc:"Balances, holds, payout methods and history",icon:"₦"},
  {href:"/creator/profile",title:"Public profile",desc:"Update your creator profile and bio",icon:"●"},
  {href:"/creator/studio",title:"AI Studio",desc:"Prepare campaign content and creative",icon:"✧"},
  {href:"/creator/ai",title:"AI Post",desc:"Generate post drafts and captions",icon:"✦"},
  {href:"/creator/post",title:"Post Studio",desc:"Edit and save your social post",icon:"▣"},
  {href:"/notifications",title:"Notifications",desc:"Check reviews, updates and notices",icon:"◉"},
  {href:"/integrations",title:"Integration hub",desc:"Connect accounts and setup tracking",icon:"↔"},
];

export default function CreatorDashboard() {
  const [jobs,setJobs]=useState<Job[]>([]);
  const [properties,setProperties]=useState<CreatorProperty[]>([]);
  const [applications,setApplications]=useState<PlacementApplication[]>([]);
  const [verified,setVerified]=useState(false);
  const [countryCode,setCountryCode]=useState<string|null>(null);
  const [earnings,setEarnings]=useState<EarningsSummary|null>(null);
  const [loading,setLoading]=useState(true);
  const [refreshing,setRefreshing]=useState(false);
  const [error,setError]=useState("");
  const load=useCallback(async(initial=false)=>{
    const db=supabase;
    if(!db){setError("AdBridge database is not connected.");setLoading(false);setRefreshing(false);return;}
    if(initial)setLoading(true);else setRefreshing(true);
    setError("");
    const {data:{user},error:authError}=await db.auth.getUser();
    if(authError||!user){window.location.href="/login";return;}
    const [jobRes,profileRes,propertyRes,applicationRes,earningsRes]=await Promise.all([
      db.from("creator_campaigns").select("id,status,campaigns(name,payment_rate,platform)").eq("creator_id",user.id).order("created_at",{ascending:false}),
      db.from("profiles").select("role,verified,country_code").eq("id",user.id).maybeSingle(),
      db.from("publisher_properties").select("id,name,property_type,verified").eq("publisher_id",user.id).order("created_at",{ascending:false}),
      db.from("publisher_campaigns").select("status").eq("publisher_id",user.id),
      db.rpc("get_creator_earnings_summary"),
    ]);
    if(profileRes.error){setError("Your Creator account could not be verified. Refresh and try again.");setLoading(false);setRefreshing(false);return;}
    if(!profileRes.data||profileRes.data.role!=="creator"){window.location.href=profileRes.data?.role==="advertiser"?"/advertiser":"/";return;}
    if(!profileRes.data.verified){window.location.href="/creator/verification";return;}
    const failures=[jobRes.error,propertyRes.error,applicationRes.error,earningsRes.error].filter(Boolean);
    if(failures.length)setError("Some dashboard information could not be loaded. Refresh to retry.");
    setJobs((jobRes.data||[]) as unknown as Job[]);
    setVerified(!!profileRes.data.verified);
    setCountryCode(profileRes.data.country_code || null);
    setProperties((propertyRes.data||[]) as CreatorProperty[]);
    setApplications((applicationRes.data||[]) as PlacementApplication[]);
    if(!earningsRes.error)setEarnings(earningsRes.data as EarningsSummary);
    setLoading(false);setRefreshing(false);
  },[]);
  useEffect(()=>{void load(true)},[load]);

  // Live refresh when creator jobs, publisher inventory, applications or payouts change.
  useEffect(()=>{
    let channel: ReturnType<NonNullable<typeof supabase>["channel"]> | null = null;
    let disposed=false;
    async function connect(){
      if(!supabase)return;
      const{data:{user}}=await supabase.auth.getUser();
      if(!user||disposed)return;
      channel=supabase.channel(`creator-dashboard-${user.id}`)
        .on("postgres_changes",{event:"*",schema:"public",table:"creator_campaigns",filter:`creator_id=eq.${user.id}`},()=>{void load(false)})
        .on("postgres_changes",{event:"*",schema:"public",table:"publisher_properties",filter:`publisher_id=eq.${user.id}`},()=>{void load(false)})
        .on("postgres_changes",{event:"*",schema:"public",table:"publisher_campaigns",filter:`publisher_id=eq.${user.id}`},()=>{void load(false)})
        .on("postgres_changes",{event:"*",schema:"public",table:"campaign_payments",filter:`creator_id=eq.${user.id}`},()=>{void load(false)})
        .subscribe();
    }
    void connect();
    return()=>{disposed=true;if(channel&&supabase)void supabase.removeChannel(channel)};
  },[load]);
  const counts=useMemo(()=>({
    active:jobs.filter(j=>["accepted","in_progress"].includes(j.status)).length,
    submitted:jobs.filter(j=>j.status==="submitted").length,
    approved:jobs.filter(j=>["approved","completed","paid"].includes(j.status)).length,
    placementApplied:applications.filter(a=>a.status==="applied").length,
    placementApproved:applications.filter(a=>a.status==="approved").length,
    verifiedProperties:properties.filter(p=>p.verified).length,
    pendingProperties:properties.filter(p=>!p.verified).length,
  }),[jobs,applications,properties]);
  const statusLabel=(s:string)=>s.replaceAll("_"," ");
  return <main className="dashboard creatorDash">
    <div className="dashTop"><Link href="/" className="back">← AdBridge</Link><span className="testBadge">CREATOR WORKSPACE</span><NotificationBell /></div>
    <section className="dashHero"><div><span className="eyebrow">YOUR ADBRIDGE WORKSPACE</span><h1>Find opportunities.<br/><em>Deliver. Earn.</em></h1><p>Choose how you want to participate: promote campaigns on social media, or register your website/app for placements. Both options stay inside your single Creator account.</p></div><div className="choiceRow"><button className="secondary" type="button" onClick={()=>void load()} disabled={loading||refreshing}>{refreshing?"Refreshing…":"Refresh dashboard"}</button><Link className="primary" href="/creator/campaigns">Browse creator campaigns ↗</Link><Link className="secondary" href="/creator/publishing">Website / app owner path ↗</Link></div></section>
    {error&&<div className="errorBox" role="alert">{error}</div>}
    {!loading&&!countryCode&&<div className="infoBox"><b>Add your country to match the right campaigns.</b><p>Advertisers target campaigns by country. Set your country once so AdBridge can show you eligible social campaigns and prevent mismatched applications.</p><Link href="/creator/profile">Set Creator country →</Link></div>}
    <section className="statsGrid" aria-label="Dashboard overview">
      <div><b>ACTIVE CREATOR JOBS</b><strong>{loading?"—":counts.active}</strong><small>Accepted and in progress</small></div>
      <div><b>SUBMITTED FOR REVIEW</b><strong>{loading?"—":counts.submitted}</strong><small>Awaiting advertiser review</small></div>
      <div><b>APPROVED CREATOR WORK</b><strong>{loading?"—":counts.approved}</strong><small>Approved, completed or paid</small></div>
      <div><b>VERIFIED WEBSITES & APPS</b><strong>{loading?"—":counts.verifiedProperties}</strong><small>{loading?"Loading":counts.pendingProperties+" waiting for verification"}</small></div>
    </section>
    <section className="statsGrid" aria-label="Earnings overview">
      <div><b>AVAILABLE TO WITHDRAW</b><strong>{loading?"—":earnings?"₦"+Number(earnings.available_balance||0).toLocaleString("en-NG"):"—"}</strong><small>Released earnings less withdrawal requests</small></div>
      <div><b>RELEASED EARNINGS</b><strong>{loading?"—":earnings?"₦"+Number(earnings.released_earnings||0).toLocaleString("en-NG"):"—"}</strong><small>Verified and released creator payments</small></div>
      <div><b>HELD FOR REVIEW</b><strong>{loading?"—":earnings?"₦"+Number(earnings.held_earnings||0).toLocaleString("en-NG"):"—"}</strong><small>Not yet available to withdraw</small></div>
      <div><b>PAID WITHDRAWALS</b><strong>{loading?"—":earnings?"₦"+Number(earnings.withdrawals_paid||0).toLocaleString("en-NG"):"—"}</strong><small>Recorded payout history</small></div>
    </section>
    <section className="statsGrid" aria-label="Website and app placement summary">
      <div><b>WEBSITE & APP APPLICATIONS</b><strong>{loading?"—":applications.length}</strong><small>All submitted combinations</small></div>
      <div><b>WAITING FOR REVIEW</b><strong>{loading?"—":counts.placementApplied}</strong><small>Website and app applications</small></div>
      <div><b>APPROVED PLACEMENTS</b><strong>{loading?"—":counts.placementApproved}</strong><small>Accepted inventory</small></div>
      <div><b>CREATOR LISTING</b><strong>{loading?"—":verified?"VERIFIED":"PENDING"}</strong><small>{verified?"Your listing is verified":"Submit a public promo post to verify"}</small></div>
    </section>
    <div className="dashGrid">
      <section><div className="sectionHead"><h2>Recent creator work</h2><Link href="/creator/work">See all →</Link></div>
        {loading&&<div className="successBox">Loading your campaign activity…</div>}
        {!loading&&jobs.slice(0,5).map(job=>{const campaign=first(job.campaigns);return <article className="campaign" key={job.id}><div className="campaignIcon">▶</div><div className="campaignInfo"><b>{campaign?.name||"Campaign"}</b><small>{campaign?.platform||"Multiple platforms"}</small><small>₦{Number(campaign?.payment_rate||0).toLocaleString("en-NG")}</small></div><span className={["approved","completed","paid"].includes(job.status)?"live":"review"}>{statusLabel(job.status)}</span></article>})}
        {!loading&&!jobs.length&&<div className="successBox">No accepted creator jobs yet. <Link href="/creator/campaigns">Find your first campaign →</Link></div>}
      </section>
      <aside><span className="eyebrow">WEBSITE & APP INVENTORY</span><h3>Your properties</h3>{loading?<p>Loading properties…</p>:properties.length?properties.slice(0,4).map(p=><p key={p.id}><b>{p.name}</b><small style={{display:"block"}}>{(p.property_type||"property").replaceAll("_"," ")} · {p.verified?"Verified":"Under review"}</small></p>):<p>You have not added a website or app yet.</p>}<Link href="/creator/publishing">Manage properties & apply →</Link><p><Link href="/creator/publishing/applications">Application status →</Link></p><p><Link href="/creator/publishing/integration">Server integration →</Link></p></aside>
    </div>
    <section className="quick"><h2>Workspace tools</h2><div className="quickGrid">{links.map(item=><Link href={item.href} key={item.href}><b>{item.icon}</b><span>{item.title}</span><small>{item.desc}</small></Link>)}</div></section>
    <div className="infoBox"><b>Payment and verification safety</b><p>Social metrics, website and app events and campaign outcomes are reviewed for authenticity. Tracking-link clicks alone are not verified views, and unverified events do not become payable earnings.</p><Link href="/creator/analytics">View verified performance →</Link></div>
  </main>;
}
