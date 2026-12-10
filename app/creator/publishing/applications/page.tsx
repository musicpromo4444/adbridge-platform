"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";

type Application = { id:string; campaign_id:string; selected_property_id:string|null; selected_platform:string; selected_format:string; status:string; applied_at:string|null; approved_at:string|null; completed_at:string|null };
type Campaign = { id:string; name:string; goal:string; target_country:string|null; status:string };
type Property = { id:string; name:string; property_type:string };
type ApplicationView = Application & { campaignName:string; goal:string; targetCountry:string|null; propertyName:string; propertyType:string };

const countryNames = new Intl.DisplayNames(["en"], { type:"region" });
const pretty = (value:string) => value.replaceAll("_"," ").replace(/\b\w/g, letter => letter.toUpperCase());

export default function CreatorPlacementApplications() {
  const [rows,setRows] = useState<ApplicationView[]>([]);
  const [loading,setLoading] = useState(true);
  const [refreshing,setRefreshing] = useState(false);
  const [error,setError] = useState("");

  const load = useCallback(async (initial=false) => {
    if (!supabase) { setError("AdBridge database is not connected."); setLoading(false); setRefreshing(false); return; }
    if (initial) setLoading(true); else setRefreshing(true);
    setError("");
    const {data:{user},error:authError} = await supabase.auth.getUser();
    if (authError || !user) { window.location.href="/login"; return; }
    const {data:profile,error:profileError} = await supabase.from("profiles").select("role,verified").eq("id",user.id).maybeSingle();
    if (profileError) { setError("Your Creator account could not be verified."); setLoading(false); setRefreshing(false); return; }
    if (profile?.role !== "creator") { window.location.href=profile?.role==="advertiser"?"/advertiser":"/"; return; }
    if (!profile.verified) { window.location.href="/creator/verification"; return; }

    const {data:applications,error:applicationError} = await supabase.from("publisher_campaigns")
      .select("id,campaign_id,selected_property_id,selected_platform,selected_format,status,applied_at,approved_at,completed_at")
      .eq("publisher_id",user.id).order("applied_at",{ascending:false});
    if (applicationError) { setError("Your website and app applications could not be loaded."); setRows([]); setLoading(false); setRefreshing(false); return; }

    const list=(applications||[]) as Application[];
    const campaignIds=[...new Set(list.map(item=>item.campaign_id))];
    const propertyIds=[...new Set(list.map(item=>item.selected_property_id).filter((id):id is string=>Boolean(id)))];
    const [campaignResult,propertyResult]=await Promise.all([
      campaignIds.length ? supabase.from("campaigns").select("id,name,goal,target_country,status").in("id",campaignIds) : Promise.resolve({data:[],error:null}),
      propertyIds.length ? supabase.from("publisher_properties").select("id,name,property_type").eq("publisher_id",user.id).in("id",propertyIds) : Promise.resolve({data:[],error:null})
    ]);
    if (campaignResult.error || propertyResult.error) setError("Application records loaded, but campaign or property details could not be loaded.");
    const campaignMap=new Map(((campaignResult.data||[]) as Campaign[]).map(item=>[item.id,item]));
    const propertyMap=new Map(((propertyResult.data||[]) as Property[]).map(item=>[item.id,item]));
    setRows(list.map(item=>{
      const campaign=campaignMap.get(item.campaign_id);
      const property=item.selected_property_id?propertyMap.get(item.selected_property_id):undefined;
      return {...item,campaignName:campaign?.name||"Campaign",goal:campaign?.goal||"Campaign placement",targetCountry:campaign?.target_country||null,propertyName:property?.name||"Website or app",propertyType:property?.property_type||"property"};
    }));
    setLoading(false); setRefreshing(false);
  },[]);

  useEffect(()=>{void load(true)},[load]);
  useEffect(()=>{
    let channel:ReturnType<NonNullable<typeof supabase>["channel"]>|null=null;
    let disposed=false;
    async function connect(){
      if(!supabase)return;
      const{data:{user}}=await supabase.auth.getUser();
      if(!user||disposed)return;
      channel=supabase.channel(`creator-placement-applications-${user.id}`)
        .on("postgres_changes",{event:"*",schema:"public",table:"publisher_campaigns",filter:`publisher_id=eq.${user.id}`},()=>{void load(false)})
        .subscribe();
    }
    void connect();
    return()=>{disposed=true;if(channel&&supabase)void supabase.removeChannel(channel)};
  },[load]);

  return <main className="formPage">
    <Link href="/creator/publishing" className="back">← Website & app placements</Link>
    <div className="formCard wide">
      <span className="eyebrow">CREATOR PLACEMENT APPLICATIONS</span>
      <h1>Track your <em>website and app applications.</em></h1>
      <p>See which advertiser placements you applied for, the property you selected and the latest AdBridge decision. This is part of your Creator account; you do not need a separate publisher account.</p>
      <div className="choiceRow">
        <Link className="secondary" href="/creator/publishing/integration">Tracking integration →</Link>
        <button className="secondary" type="button" onClick={()=>void load()} disabled={loading||refreshing}>{refreshing?"Refreshing…":"Refresh applications"}</button>
      </div>
      {error&&<div className="errorBox" role="alert">{error}</div>}
      {loading&&<div className="successBox">Loading your applications…</div>}
      {!loading&&!rows.length&&!error&&<div className="notificationEmpty"><h2>No placement applications yet</h2><p>Add and verify a website or app, then apply to compatible advertiser campaigns.</p><Link href="/creator/publishing">Manage website and app placements →</Link></div>}
      {!loading&&rows.length>0&&<div className="opps">{rows.map(row=><article key={row.id}>
        <div className="choiceRow"><b>{row.campaignName}</b><span className={row.status==="approved"?"live":"review"}>{pretty(row.status)}</span></div>
        <p>{pretty(row.goal)} · Audience country: {row.targetCountry?countryNames.of(row.targetCountry)||row.targetCountry:"International"}</p>
        <div className="statsGrid">
          <div><b>YOUR PROPERTY</b><strong>{row.propertyName}</strong><small>{pretty(row.propertyType)}</small></div>
          <div><b>PLACEMENT</b><strong>{pretty(row.selected_platform)}</strong><small>{pretty(row.selected_format)}</small></div>
          <div><b>APPLIED</b><strong>{row.applied_at?new Date(row.applied_at).toLocaleDateString():"—"}</strong></div>
          <div><b>APPROVED</b><strong>{row.approved_at?new Date(row.approved_at).toLocaleDateString():"—"}</strong></div>
        </div>
        {row.completed_at&&<small>Placement completed {new Date(row.completed_at).toLocaleString()}</small>}
      </article>)}</div>}
    </div>
  </main>;
}
