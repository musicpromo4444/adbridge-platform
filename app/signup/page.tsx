"use client";

import Link from "next/link";
import {useState} from "react";
import {supabase} from "@/lib/supabase";

const countryCodes = "AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW".split(" ");
const countryNames = new Intl.DisplayNames(["en"], { type: "region" });

function PasswordField({id,label,value,onChange,visible,onToggle}:{
 id:string;label:string;value:string;onChange:(value:string)=>void;visible:boolean;onToggle:()=>void;
}){
 return <div className="passwordField">
  <label htmlFor={id}>{label}</label>
  <div className="passwordInputWrap">
   <input id={id} className="textInput" type={visible?"text":"password"} autoComplete="new-password" minLength={8} required value={value} onChange={e=>onChange(e.target.value)} />
   <button type="button" className="passwordVisibility" onClick={onToggle} aria-label={visible?"Hide password":"Show password"} aria-pressed={visible} title={visible?"Hide password":"Show password"}>
    {visible?<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 3l18 18M10.6 10.6a2 2 0 002.8 2.8M9.9 5.2A10.8 10.8 0 0112 5c5 0 8.5 4.2 9.5 7-.4 1.1-1.2 2.3-2.4 3.4M6.2 6.2C3.9 7.7 2.8 9.7 2.5 12c.5 1.5 2.2 4 5.5 5.5a10.5 10.5 0 004 1c1 0 1.9-.1 2.8-.4" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"/></svg>:<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2.5 12S6 5 12 5s9.5 7 9.5 7-3.5 7-9.5 7-9.5-7-9.5-7z" fill="none" stroke="currentColor" strokeWidth="1.7"/><circle cx="12" cy="12" r="2.7" fill="none" stroke="currentColor" strokeWidth="1.7"/></svg>}
   </button>
  </div>
 </div>;
}

export default function Signup(){
 const [role,setRole]=useState<"creator"|"advertiser">("creator");
 const [name,setName]=useState("");
 const [countryCode,setCountryCode]=useState("");
 const [email,setEmail]=useState("");
 const [password,setPassword]=useState("");
 const [confirmPassword,setConfirmPassword]=useState("");
 const [showPassword,setShowPassword]=useState(false);
 const [showConfirmPassword,setShowConfirmPassword]=useState(false);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState("");
 const [done,setDone]=useState("");

 async function submit(e:React.FormEvent){
  e.preventDefault();
  if(!supabase){setError("Database connection is not configured.");return;}
  if(role==="creator"&&!countryCode){setError("Choose your country so AdBridge can match you with eligible campaigns.");return;}
  if(password.length<8){setError("Your password must be at least 8 characters.");return;}
  if(password!==confirmPassword){setError("Your passwords do not match. Please check both fields.");return;}
  setBusy(true);setError("");setDone("");
  const {data,error:signUpError}=await supabase.auth.signUp({
   email:email.trim(),password,
   options:{data:{role,display_name:name.trim()}}
  });
  if(signUpError||!data.user){
   setError(signUpError?.message||"We couldn't create your account. Please try again.");
   setBusy(false);return;
  }
  if(!data.session){
   setError("Email confirmation is still enabled in Supabase. To create accounts without a verification link, turn off Confirm email in Supabase Authentication settings, then try again.");
   setBusy(false);return;
  }
  const {data:profileResult,error:profileError}=await supabase.rpc("create_my_profile",{
   p_role:role,p_display_name:name.trim(),p_country_code:role==="creator"?countryCode:null
  });
  if(profileError||!profileResult?.ok){
   setError(profileError?.message||"Your login was created, but we couldn't finish setting up your profile. Please contact support.");
   setBusy(false);return;
  }
  try{
   localStorage.setItem("adbridge-user-id",data.user.id);
   if(role==="creator")localStorage.setItem("adbridge-creator-id",data.user.id);
  }catch{}
  window.location.href=role==="advertiser"?"/advertiser":"/creator/verification";
 }

 return <main className="formPage"><div className="formCard">
  <span className="eyebrow">JOIN ADBRIDGE</span>
  <h1>Create your <em>account.</em></h1>
  <p>Choose Advertiser to launch campaigns or Creator to publish on social media and earn from website and app ad placements.</p>
  <div className="choices">
   <button type="button" className={role==="creator"?"selected":""} onClick={()=>setRole("creator")}>Creator</button>
   <button type="button" className={role==="advertiser"?"selected":""} onClick={()=>setRole("advertiser")}>Advertiser</button>
  </div>
  <form onSubmit={submit}>
   <label htmlFor="signup-name">Name / brand name</label>
   <input id="signup-name" className="textInput" autoComplete="name" required value={name} onChange={e=>setName(e.target.value)} />
   <label htmlFor="signup-email">Email address</label>
   <input id="signup-email" className="textInput" type="email" autoComplete="email" required value={email} onChange={e=>setEmail(e.target.value)} />
   {role==="creator"&&<><label htmlFor="signup-country">Your country</label><select id="signup-country" className="textInput" required value={countryCode} onChange={e=>setCountryCode(e.target.value)}><option value="">Choose your country</option>{countryCodes.map(code=><option key={code} value={code}>{countryNames.of(code)||code}</option>)}</select><small className="passwordHint">Advertisers target campaigns by country. You can update this later in your Creator profile.</small></>}
   <PasswordField id="signup-password" label="Create password" value={password} onChange={setPassword} visible={showPassword} onToggle={()=>setShowPassword(v=>!v)} />
   <PasswordField id="signup-confirm-password" label="Confirm password" value={confirmPassword} onChange={setConfirmPassword} visible={showConfirmPassword} onToggle={()=>setShowConfirmPassword(v=>!v)} />
   <p className="passwordHint">Use at least 8 characters. You can tap the eye icon to check what you typed.</p>
   {error&&<div className="errorBox" role="alert">{error}</div>}
   {done&&<div className="successBox" role="status">{done}</div>}
   <button className="primary fullButton" disabled={busy}>{busy?"Creating account…":"Create account →"}</button>
  </form>
  <p>Already have an account? <Link href="/login">Sign in</Link></p>
  <Link className="secondary fullButton" href="/">← Back home</Link>
 </div></main>;
}
