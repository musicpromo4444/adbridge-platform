"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";

type Campaign={id:string;name:string;goal:string;instructions:string|null;platform:string|null;payment_method:string|null;payment_rate:number|null;max_budget:number|null;target_country:string|null};
type Asset={asset_type:string;asset_url:string|null};type CampaignFormat={format:string;status:string;requirements:string};
type CampaignTest={id:string;title:string;instructions:string;action_label:string;action_url:string|null;required:boolean};

export default function CampaignDetails(){
 const params=useParams<{id:string}>();const [campaign,setCampaign]=useState<Campaign|null>(null);const [assets,setAssets]=useState<Asset[]>([]);const [formats,setFormats]=useState<CampaignFormat[]>([]);const [targets,setTargets]=useState<string[]>([]);const [destinationUrl,setDestinationUrl]=useState<string|null>(null);const [campaignTest,setCampaignTest]=useState<CampaignTest|null>(null);const [loading,setLoading]=useState(true);const [phase,setPhase]=useState<"locked"|"understand"|"test"|"unlocked"|"verification">("locked");const [saving,setSaving]=useState(false);const [actionOpened,setActionOpened]=useState(false);const [error,setError]=useState("");const [verificationRequired,setVerificationRequired]=useState(false);const [countryMismatch,setCountryMismatch]=useState(false);const [alreadyAccepted,setAlreadyAccepted]=useState(false);
  useEffect(()=>{async function load(){if(!supabase){setError("AdBridge database is not connected yet.");setLoading(false);return}
 const{data:{user},error:authError}=await supabase.auth.getUser();if(authError||!user){window.location.href="/login";return}
 const{data:profile,error:profileError}=await supabase.from("profiles").select("role,verified,country_code").eq("id",user.id).maybeSingle();
 if(profileError){setError("We couldn't verify your Creator account. Refresh and try again.");setLoading(false);return}
 if(profile?.role!=="creator"){window.location.href=profile?.role==="advertiser"?"/advertiser":"/";return}
 if(!profile.verified){window.location.href="/creator/verification";return}
 const [{data,error:campaignError},{data:assetData},{data:formatData},{data:targetData},{data:destinationData},{data:testData,error:testError},{data:settings}]=await Promise.all([
  supabase.from("campaigns").select("id,name,goal,instructions,platform,payment_method,payment_rate,max_budget,target_country").eq("id",params.id).single(),
  supabase.from("campaign_assets").select("asset_type,asset_url").eq("campaign_id",params.id),
  supabase.from("campaign_formats").select("format,status,requirements").eq("campaign_id",params.id),
  supabase.from("campaign_platforms").select("platform").eq("campaign_id",params.id).eq("enabled",true),
  supabase.from("campaign_destination_urls").select("target_url").eq("campaign_id",params.id).maybeSingle(),
  supabase.from("campaign_tests").select("id,title,instructions,action_label,action_url,required").eq("campaign_id",params.id).eq("required",true).order("created_at",{ascending:false}).limit(1).maybeSingle(),
  supabase.from("platform_settings").select("require_creator_verification").eq("id",1).maybeSingle()
 ]);
 if(campaignError||!data){setError("This campaign could not be found.");setLoading(false);return}if(testError){setError("The campaign test could not be loaded.");setLoading(false);return}
 setCampaign(data);setCountryMismatch(Boolean(data.target_country && data.target_country !== profile.country_code));setAssets(assetData??[]);setFormats(formatData??[]);setTargets((targetData??[]).map((item:{platform:string})=>item.platform));setDestinationUrl(destinationData?.target_url||null);setCampaignTest(testData??null);const required=Boolean(settings?.require_creator_verification);setVerificationRequired(required);
 const creatorId=user.id;let alreadyAccepted=false;let testCompleted=false;
 if(creatorId){
  const {data:job,error:jobError}=await supabase.from("creator_campaigns").select("id,status").eq("campaign_id",params.id).eq("creator_id",creatorId).limit(1).maybeSingle();
  if(jobError){setError("We could not check your campaign access. Refresh and try again.");setLoading(false);return}
  alreadyAccepted=Boolean(job);
  if(testData){
   const {data:completion,error:completionError}=await supabase.from("creator_campaign_test_acknowledgements").select("id").eq("campaign_test_id",testData.id).eq("creator_id",creatorId).maybeSingle();
   if(completionError){setError("We could not verify your saved campaign acknowledgement. Refresh and try again.");setLoading(false);return}
   testCompleted=Boolean(completion);
  }
 }
 setAlreadyAccepted(alreadyAccepted);
 if(alreadyAccepted||!testData||testCompleted)setPhase("unlocked");
 setLoading(false)}load()},[params.id]);

 async function completeTest(){setSaving(true);setError("");if(!supabase||!campaignTest){setError("The campaign acknowledgement is not available.");setSaving(false);return}const {data:{user}}=await supabase.auth.getUser();if(!user){setError("Sign in before acknowledging this campaign.");setSaving(false);return}const {error:e}=await supabase.rpc("complete_campaign_test_acknowledgement",{p_campaign_test_id:campaignTest.id,p_external_resource_opened_self_reported:actionOpened});if(e){setError(e.message||"We couldn\'t save your campaign acknowledgement yet.");setSaving(false);return}setPhase("unlocked");setSaving(false)}

 if(loading)return <main className="formPage"><div className="formCard"><span className="eyebrow">CAMPAIGN</span><h1>Loading...</h1></div></main>;
 if(error||!campaign)return <main className="formPage"><Link href="/creator/campaigns" className="back">← Campaigns</Link><div className="formCard"><div className="successBox">{error||"Campaign unavailable."}</div></div></main>;
 const actionAsset=assets.find(a=>a.asset_type==="website_app_link"&&a.asset_url)||null;const hasActionLink=Boolean(campaignTest?.action_url||actionAsset?.asset_url);const formatNames:Record<string,string>={web:"Web",web_app:"Web App",android_app:"Android App",ios_app:"iOS App",social_post:"Social Post",social_story:"Social Story",social_reel:"Social Reel",social_video:"Social Video",web_banner:"Web Banner",web_native:"Web Native",web_interstitial:"Web Interstitial",web_video:"Web Video",app_banner:"App Banner",app_native:"App Native",app_interstitial:"App Interstitial",app_video:"App Video",app_rewarded_video:"Rewarded Video"};const platformNames:Record<string,string>={instagram:"Instagram",tiktok:"TikTok",youtube:"YouTube",facebook:"Facebook",x:"X",snapchat:"Snapchat",linkedin:"LinkedIn",website:"Website",web_app:"Web App",android_app:"Android App",ios_app:"iOS App"};

 return <main className="formPage"><Link href="/creator/campaigns" className="back">← Campaigns</Link><div className="formCard wide">
 <span className="eyebrow">CAMPAIGN DETAILS</span><div className="lockHero"><div className="lockIcon">{phase==="unlocked"?"🔓":"🔒"}</div><div><h1>{campaign.name}</h1><p>{phase==="unlocked"?"Campaign unlocked. You can now participate.":"Complete the short campaign test before you can participate."}</p></div></div>
 <div className="detailGrid"><section><h2>What the advertiser wants</h2><p><strong>Goal:</strong> {campaign.goal}</p><p><strong>Creator country:</strong> {campaign.target_country ? new Intl.DisplayNames(["en"],{type:"region"}).of(campaign.target_country) || campaign.target_country : "International"}</p><p>{campaign.instructions||"Follow the advertiser's campaign instructions carefully."}</p>{campaign.platform&&<p><strong>Platform:</strong> {campaign.platform}</p>}{destinationUrl&&<p><strong>Promote this URL:</strong> <a href={destinationUrl} target="_blank" rel="noreferrer">{destinationUrl}</a></p>}</section><aside><span className="eyebrow">PAYMENT</span><h2>₦{Number(campaign.payment_rate??0).toLocaleString()}</h2><p>{String(campaign.payment_method||"").replaceAll("_"," ")} · Per approved creator task.</p><p>Payment is released after your completed work is approved.</p></aside></div>
 <section className="infoBox"><b>Required creator platforms</b><p>{targets.length?targets.map(x=>platformNames[x]||x).join(" · "):campaign.platform||"As listed in campaign instructions"}</p><b>Delivery formats</b><p>{formats.filter(f=>f.status==="ready").map(f=>formatNames[f.format]||f.format).join(" · ")||"Follow the advertiser instructions"}</p></section>

 {assets.some(asset=>!!asset.asset_url)&&<section className="unlockBox"><span className="eyebrow">ADVERTISER MATERIALS</span><h2>Files and brand assets</h2><p>Use these materials when preparing your campaign work. Follow the advertiser's instructions and any usage restrictions.</p><div className="opps">{assets.filter(asset=>!!asset.asset_url).map((asset,index)=>{const url=asset.asset_url as string;const clean=url.toLowerCase().split("?")[0];const image=/\.(png|jpe?g|webp)$/.test(clean);const video=/\.mp4$/.test(clean);const pdf=/\.pdf$/.test(clean);return <article key={url+index}><b>{asset.asset_type.replaceAll("_"," ")}</b>{image?<img src={url} alt="Advertiser campaign asset" style={{width:"100%",maxHeight:280,objectFit:"contain",borderRadius:12}}/>:video?<video src={url} controls style={{width:"100%",maxHeight:320,borderRadius:12}}/>:null}<a href={url} target="_blank" rel="noreferrer">{pdf?"Open PDF asset":"Open campaign file"} ↗</a></article>})}</div></section>}
 {phase==="locked"&&<div className="testModalBackdrop"><div className="testModal"><div className="lockIcon">🔒</div><span className="eyebrow">CAMPAIGN LOCKED</span><h2>Before you participate</h2><p>{campaign.instructions||"Read the campaign instructions carefully. You will need to understand and follow them before you can join."}</p><p className="modalHint">Do you understand what this advertiser wants you to do?</p><div className="choiceRow"><button className="primary" onClick={()=>setPhase("understand")}>Yes, I understand →</button><button className="secondary" onClick={()=>setPhase("locked")}>No, I don't</button></div></div></div>}
 {phase==="understand"&&<div className="unlockBox"><span className="eyebrow">STEP 1 · UNDERSTANDING CHECK</span><h2>Good. Now prove you understand it.</h2><p>{campaignTest?.instructions||"The advertiser requires a short understanding check before participation."}</p><div className="choiceRow"><button className="primary" onClick={()=>setPhase("test")}>Continue to test →</button><button className="secondary" onClick={()=>setPhase("locked")}>Show me again</button></div></div>}
 {phase==="test"&&<div className="unlockBox"><span className="eyebrow">STEP 2 · CAMPAIGN TEST</span><h2>{campaignTest?.title||"Complete this short campaign test"}</h2><p>{campaignTest?.instructions||"Review the campaign instructions, then confirm that you understand what a viewer must do."}</p>{campaignTest?.action_url&&<a className="secondary" href={campaignTest.action_url} target="_blank" rel="noreferrer" onClick={()=>setActionOpened(true)}>{campaignTest.action_label||"Open campaign resource"} ↗</a>}{actionAsset?.asset_url&&<a className="secondary" href={actionAsset.asset_url} target="_blank" rel="noreferrer" onClick={()=>setActionOpened(true)}>Open advertiser link ↗</a>}<button className="primary" disabled={saving||(hasActionLink&&!actionOpened)} onClick={completeTest}>{saving?"Saving…":"Confirm acknowledgement →"}</button><small>{hasActionLink?(actionOpened?"You confirmed that you opened the campaign resource. This is self-reported and does not verify activity on the external website.":"Open the campaign resource first. The link-open acknowledgement is self-reported and does not verify external activity."):"No external action link is configured. This step records your acknowledgement only."}</small></div>}
 {error&&<div className="errorBox" role="alert">{error}</div>}
 {phase==="unlocked"&&<><CampaignRequirements campaign={campaign} platforms={targets}/><AcceptCampaign campaignId={campaign.id} verificationRequired={verificationRequired} countryMismatch={countryMismatch} alreadyAccepted={alreadyAccepted}/></>}
 </div></main>
}

function AcceptCampaign({campaignId,verificationRequired,countryMismatch,alreadyAccepted}:{campaignId:string;verificationRequired:boolean;countryMismatch:boolean;alreadyAccepted:boolean}){
 const [busy,setBusy]=useState(false);const [error,setError]=useState("");
 async function accept(){
  if(!supabase)return;
  setBusy(true);setError("");
  const {data,error:acceptError}=await supabase.rpc("accept_creator_campaign",{p_campaign_id:campaignId});
  if(acceptError){setError(acceptError.message||"Could not accept this campaign.");setBusy(false);return}
  if(!data?.success||!data?.job_id){setError("AdBridge did not confirm campaign access. Please refresh and try again.");setBusy(false);return}
  window.location.assign("/creator/work");
 }
 return <div className="unlockBox"><div className="successBox">✓ Campaign access is ready.</div><h2>Campaign unlocked</h2><p>{countryMismatch&&!alreadyAccepted?"Your saved Creator profile country does not match this campaign. Update your country before accepting.":verificationRequired?"Your creator account must be verified before you can accept this campaign.":"Review the advertiser instructions before you start creating."}</p>{error&&<div className="errorBox" role="alert">{error}</div>}{countryMismatch&&!alreadyAccepted&&<Link className="secondary" href="/creator/profile">Update Creator profile country →</Link>}<button className="primary" disabled={busy||(countryMismatch&&!alreadyAccepted)} onClick={accept}>{busy?"Opening…":alreadyAccepted?"Open your campaign work →":"Accept & start campaign →"}</button><small>AdBridge checks your creator account, campaign status and required acknowledgement before creating your campaign job.</small></div>
}
function CampaignRequirements({campaign,platforms}:{campaign:Campaign;platforms:string[]}){const m=(campaign.payment_method||"").toLowerCase();const socialPlatforms=platforms.filter(p=>["instagram","tiktok","youtube","facebook","x","snapchat","linkedin"].includes(p));const auto=["views","cpm"].includes(m)&&socialPlatforms.length>0;const platformLabel=socialPlatforms.map(p=>({instagram:"Instagram",tiktok:"TikTok",youtube:"YouTube",facebook:"Facebook",x:"X",snapchat:"Snapchat",linkedin:"LinkedIn"} as Record<string,string>)[p]||p).join(" / ");return <div className="unlockBox"><span className="eyebrow">BEFORE YOU START</span><h2>Creator steps</h2><ol><li>Create and publish the required content exactly as instructed.</li>{auto&&<li>Connect your {platformLabel} account to AdBridge so results can be verified.</li>}<li>Keep the post public while the campaign is active.</li>{auto&&<li>AdBridge will check and record the campaign metric automatically.</li>}{!auto&&<li>Submit your published post link and any proof requested by the advertiser.</li>}<li>Payment is released according to the campaign payment rules after verification or approval.</li></ol>{auto&&<Link className="secondary" href="/creator/connections">Connect social account(s) →</Link>}{auto&&<p><small>AdBridge verifies total views, not unique viewers.</small></p>}</div>}
