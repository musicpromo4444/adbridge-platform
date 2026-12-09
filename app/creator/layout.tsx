"use client";

import {useEffect,useState,type ReactNode} from "react";
import {usePathname} from "next/navigation";
import {supabase} from "@/lib/supabase";

export default function CreatorLayout({children}:{children:ReactNode}){
 const pathname=usePathname();
 const[ready,setReady]=useState(pathname==="/creator/verification");
 const[accessError,setAccessError]=useState("");
 useEffect(()=>{
  let live=true;
  async function check(){
   if(pathname==="/creator/verification"){setReady(true);setAccessError("");return}
   setReady(false);setAccessError("");
   const db=supabase;
   if(!db){if(live){setAccessError("AdBridge database connection is unavailable. Creator pages are locked until access can be verified.");setReady(true)}return}
   const{data:{user},error:authError}=await db.auth.getUser();
   if(authError||!user){window.location.href="/login";return}
   const{data:profile,error}=await db.from("profiles").select("role,verified").eq("id",user.id).maybeSingle();
   if(!live)return;
   if(error){setAccessError("Your Creator access could not be verified. Refresh and try again.");setReady(true);return}
   if(profile?.role!=="creator"){window.location.href=profile?.role==="advertiser"?"/advertiser":"/";return}
   if(!profile.verified){window.location.href="/creator/verification";return}
   setReady(true);
  }
  void check();
  return()=>{live=false};
 },[pathname]);
 if(!ready)return <main className="formPage"><div className="formCard"><span className="eyebrow">CREATOR ACCOUNT</span><h1>Checking your <em>access…</em></h1></div></main>;
 if(accessError)return <main className="formPage"><div className="formCard"><span className="eyebrow">CREATOR ACCOUNT</span><h1>Access <em>temporarily unavailable.</em></h1><div className="errorBox" role="alert">{accessError}</div></div></main>;
 return <>{children}</>;
}
