"use client";
import Link from "next/link";
import {useEffect,useMemo,useState} from "react";
import {supabase} from "@/lib/supabase";

type ReportRow={section:string;metric:string;value:string|number};
const money=(v:unknown)=>"₦"+Number(v||0).toLocaleString("en-NG",{maximumFractionDigits:2});
const number=(v:unknown)=>Number(v||0).toLocaleString("en-NG");
function csvCell(value:unknown){const s=String(value??"");return '"'+s.replaceAll('"','""')+'"';}

export default function Reports(){
 const[role,setRole]=useState(""),[rows,setRows]=useState<ReportRow[]>([]),[loading,setLoading]=useState(true),[error,setError]=useState(""),[generated,setGenerated]=useState("");
 useEffect(()=>{let live=true;async function load(){
  if(!supabase){setError("AdBridge database is not connected.");setLoading(false);return}
  const{data:{user},error:authError}=await supabase.auth.getUser();if(authError||!user){window.location.href="/login";return}
  const{data:profile,error:profileError}=await supabase.from("profiles").select("role").eq("id",user.id).maybeSingle();
  if(profileError||!profile?.role){setError("Your account role could not be confirmed.");setLoading(false);return}
  const accountRole=String(profile.role);setRole(accountRole);let report:ReportRow[]=[];
  if(accountRole==="creator"){
   const[a,e]=await Promise.all([supabase.rpc("get_creator_measurement_summary"),supabase.rpc("get_creator_earnings_summary")]);
   if(a.error||e.error){setError("Creator report data could not be loaded.");setLoading(false);return}
   const m=(a.data||{}) as Record<string,unknown>,s=(e.data||{}) as Record<string,unknown>;
   report=[
    {section:"Performance",metric:"Campaigns joined",value:number(m.campaigns_joined)},
    {section:"Performance",metric:"Verified views",value:number(m.verified_views)},
    {section:"Performance",metric:"Verified clicks",value:number(m.clicks_verified)},
    {section:"Performance",metric:"Raw clicks (not all payable)",value:number(m.clicks_raw)},
    {section:"Performance",metric:"Verified conversions",value:number(m.conversions_verified)},
    {section:"Performance",metric:"Verified website/app events",value:number(m.publisher_events_verified)},
    {section:"Earnings",metric:"Available balance",value:money(s.available_balance)},
    {section:"Earnings",metric:"Released earnings",value:money(s.released_earnings)},
    {section:"Earnings",metric:"Held earnings",value:money(s.held_earnings)},
    {section:"Earnings",metric:"One-time onboarding reward (USD)",value:"$"+Number(s.onboarding_reward_usd||0).toFixed(2)},
    {section:"Earnings",metric:"Flat fee per withdrawal (USD)",value:"$"+Number(s.withdrawal_fee_usd||1).toFixed(2)},
    {section:"Earnings",metric:"Approximate flat fee (NGN)",value:s.withdrawal_fee_ngn==null?"FX not configured":money(s.withdrawal_fee_ngn)},
    {section:"Earnings",metric:"Gross withdrawals paid",value:money(s.withdrawals_paid_gross)},
    {section:"Earnings",metric:"Net withdrawals paid",value:money(s.withdrawals_paid)},
    {section:"Earnings",metric:"First / later withdrawal minimum (USD)",value:"$"+String(s.minimum_withdrawal_usd||50)}
   ];
  }else if(accountRole==="advertiser"){
   const{data,error:e}=await supabase.rpc("get_advertiser_measurement_summary");if(e){setError("Advertiser campaign report could not be loaded.");setLoading(false);return}
   for(const item of (Array.isArray(data)?data:[]) as Record<string,unknown>[]){const name=String(item.campaign_name||item.name||"Campaign");for(const [key,label] of [["verified_views","Verified views"],["clicks_verified","Verified clicks"],["clicks_raw","Raw clicks"],["conversions_verified","Verified conversions"],["publisher_impressions_verified","Creator website/app impressions"],["publisher_video_views_verified","Creator website/app video views"],["publisher_clicks_verified","Creator website/app clicks"],["publisher_installs_verified","Verified app installs"],["confirmed_funding","Confirmed funding"],["payouts_released","Creator payouts released"],["payouts_held","Creator payouts held"]] as const){if(item[key]!==undefined)report.push({section:name,metric:label,value:key.includes("funding")||key.includes("payout")?money(item[key]):number(item[key])})}}
   if(!report.length)report=[{section:"Campaigns",metric:"Campaign count",value:0}];
  }else if(accountRole==="admin"){
   const{data,error:e}=await supabase.rpc("admin_financial_reconciliation");if(e){setError("Platform financial report could not be loaded.");setLoading(false);return}
   const d=(data||{}) as Record<string,any>,t=(d.totals||{}) as Record<string,unknown>;
   for(const [key,label] of [["campaign_count","Campaign count"],["funding_ledger_total","Funding ledger total"],["onboarding_rewards_ngn","Creator onboarding rewards (NGN)"],["onboarding_rewards_usd","Creator onboarding rewards (USD)"],["refund_ledger_total","Refund ledger total"],["refunds_pending","Refunds pending"],["refunds_confirmed","Refunds confirmed"],["platform_fees_total","Platform fees total"],["platform_fees_released","Platform fees released"],["creator_payouts_committed","Creator payouts committed"],["creator_payouts_released","Creator payouts released"],["creator_payouts_held","Creator payouts held"],["withdrawals_pending","Gross withdrawals pending"],["withdrawals_approved","Gross withdrawals approved"],["withdrawals_paid","Gross withdrawals paid"],["withdrawals_rejected","Withdrawals rejected"],["withdrawal_fees_committed_ngn","Flat fees committed (NGN)"],["withdrawal_fees_paid_ngn","Flat fees paid (NGN)"],["withdrawal_fees_committed_usd","Flat fees committed (USD)"],["withdrawal_fees_paid_usd","Flat fees paid (USD)"],["withdrawal_net_committed_ngn","Net payouts committed (NGN)"],["withdrawal_net_paid_ngn","Net payouts paid (NGN)"],["withdrawal_net_committed_usd","Net payouts committed (USD)"],["withdrawal_net_paid_usd","Net payouts paid (USD)"],["withdrawal_count","Withdrawal requests"]] as const){if(t[key]!==undefined)report.push({section:"Platform totals",metric:label,value:key.includes("count")?number(t[key]):key.endsWith("_usd")?"$"+Number(t[key]||0).toFixed(2):money(t[key])})}
   for(const item of (Array.isArray(d.issues)?d.issues:[]) as Record<string,unknown>[]){report.push({section:"Financial exceptions",metric:String(item.campaign_name||item.issue||"Campaign issue"),value:String(item.issue||"Needs review")})}
   for(const item of (Array.isArray(d.withdrawal_issues)?d.withdrawal_issues:[]) as Record<string,unknown>[]){report.push({section:"Withdrawal exceptions",metric:String(item.display_name||item.user_id||"Account"),value:"Over-reserved: "+money(item.over_reserved_amount)})}
  }else{setError("Reports are available to advertiser, creator and admin accounts.");setLoading(false);return}
  if(!live)return;setRows(report);setGenerated(new Date().toLocaleString());setLoading(false);
 }void load();return()=>{live=false}},[]);
 const sections=useMemo(()=>Array.from(new Set(rows.map(r=>r.section))),[rows]);
 function exportCsv(){const lines=[["Section","Metric","Value"],...rows.map(r=>[r.section,r.metric,r.value])];const csv="\uFEFF"+lines.map(row=>row.map(csvCell).join(",")).join("\r\n");const url=URL.createObjectURL(new Blob([csv],{type:"text/csv;charset=utf-8"}));const a=document.createElement("a");a.href=url;a.download="adbridge-report-"+role+"-"+new Date().toISOString().slice(0,10)+".csv";a.click();URL.revokeObjectURL(url);}
 function exportExcel(){const table=[["Section","Metric","Value"],...rows.map(r=>[r.section,r.metric,r.value])];const xml='<?xml version="1.0"?><?mso-application progid="Excel.Sheet"?><Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet"><Worksheet ss:Name="AdBridge Report"><Table>'+table.map(row=>"<Row>"+row.map(value=>'<Cell><Data ss:Type="String">'+String(value??"").replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;")+'</Data></Cell>').join("")+"</Row>").join("")+"</Table></Worksheet></Workbook>";const url=URL.createObjectURL(new Blob([xml],{type:"application/vnd.ms-excel;charset=utf-8"}));const a=document.createElement("a");a.href=url;a.download="adbridge-report-"+role+"-"+new Date().toISOString().slice(0,10)+".xls";a.click();URL.revokeObjectURL(url);}
 return <main className="formPage"><Link href={role==="admin"?"/admin":role==="advertiser"?"/advertiser":"/creator"} className="back">← Dashboard</Link><div className="formCard wide">
  <span className="eyebrow">ADBRIDGE REPORTS</span><h1>Your activity. <em>Clearly reported.</em></h1><p>{role==="admin"?"Platform-wide financial reconciliation and exception reporting.":role==="advertiser"?"Your campaign delivery, verified results and funding only.":"Your verified campaign activity and earnings only."}</p>
  {loading&&<div className="successBox">Generating your report…</div>}{error&&<div className="successBox" role="alert">{error}</div>}
  {!loading&&!error&&<><div className="choiceRow"><button className="primary" onClick={exportExcel}>Export Excel workbook ↓</button><button className="secondary" onClick={exportCsv}>Export CSV ↓</button><button className="secondary" onClick={()=>window.print()}>Print / Save PDF</button></div><p className="fieldHint">Generated {generated}. Excel workbook and CSV exports are available. Use Print → Save as PDF for a PDF copy.</p>
  {sections.map(section=><section className="quick" key={section}><h2>{section}</h2><div className="opps">{rows.filter(r=>r.section===section).map((r,i)=><article key={r.metric+i}><b>{r.metric}</b><h3>{r.value}</h3></article>)}</div></section>)}
  {!rows.length&&<div className="successBox">No report data is available yet.</div>}</>}
 </div></main>
}