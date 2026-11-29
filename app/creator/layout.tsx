"use client";

import {useEffect,useState,type ReactNode} from "react";
import {usePathname} from "next/navigation";
import {supabase} from "@/lib/supabase";

export default function CreatorLayout({children}:{children:ReactNode}){
 const pathname=usePathname();
 const[ready,setReady]=useState(pathname==="/creator/verification");
 useEffect(()=>{
  let live=true;
  async function check(){
   if(pathname==="/creator/verification"){setReady(true);return}
   setReady(false);
   const db=supabase;if(!db){setReady(true);return}
   const{data:{user},error:authError}=await db.auth.getUser();
   if(authError||!user){window.location.href="/login";return}
   const{data:profile,error}=await db.from("profiles").select("role,verified").eq("id",user.id).maybeSingle();
   if(!live)return;
   if(error){setReady(true);return}
   if(["creator","publisher"].includes(profile?.role||"")&&(!profile||!profile.verified)){window.location.href="/creator/verification";return}
   if(!profile||!["creator","publisher"].includes(profile.role||"")){window.location.href="/";return}
   setReady(true);
  }
  void check();
  return()=>{live=false};
 },[pathname]);
 if(!ready)return <main className="formPage"><div className="formCard"><span className="eyebrow">CREATOR ACCOUNT</span><h1>Checking your <em>access…</em></h1></div></main>;
 return <>{children}</>;
}