"use client";
import Link from "next/link";
import {useEffect,useState} from "react";
import {supabase} from "@/lib/supabase";

type Material={id:string;title:string;instructions:string;suggested_copy:string;image_path:string|null;video_path:string|null;is_active:boolean;sort_order:number;created_at:string};
const MAX=100*1024*1024;
export default function CreatorPromoAdmin(){
 const[rows,setRows]=useState<Material[]>([]),[title,setTitle]=useState(""),[instructions,setInstructions]=useState(""),[copy,setCopy]=useState(""),[image,setImage]=useState<File|null>(null),[video,setVideo]=useState<File|null>(null),[busy,setBusy]=useState(false),[loading,setLoading]=useState(true),[error,setError]=useState(""),[message,setMessage]=useState("");
 async function load(){
  if(!supabase){setError("Database connection is not ready.");setLoading(false);return}
  const{data:{user},error:authError}=await supabase.auth.getUser();if(authError||!user){location.href="/login";return}
  const{data:p}=await supabase.from("profiles").select("role").eq("id",user.id).maybeSingle();if(p?.role!=="admin"){location.href="/";return}
  const{data,error:e}=await supabase.from("creator_promo_materials").select("id,title,instructions,suggested_copy,image_path,video_path,is_active,sort_order,created_at").order("sort_order").order("created_at",{ascending:false});
  if(e){setError("Promo materials could not be loaded.");setRows([])}else setRows((data||[]) as Material[]);setLoading(false);
 }
 useEffect(()=>{void load()},[]);
 function choose(file:File|null,type:"image"|"video"){
  if(!file)return;
  const valid=type==="image"?["image/jpeg","image/png","image/webp"].includes(file.type):file.type==="video/mp4";
  if(!valid||file.size>MAX){setError(type==="image"?"Choose a JPG, PNG or WebP image under 100 MB.":"Choose an MP4 video under 100 MB.");return}
  setError("");if(type==="image")setImage(file);else setVideo(file);
 }
 async function save(e:React.FormEvent){
  e.preventDefault();if(!supabase)return;
  if(!title.trim()||(!image&&!video)){setError("Add a title and at least one image or MP4 video.");return}
  const{data:{user}}=await supabase.auth.getUser();if(!user)return;
  setBusy(true);setError("");setMessage("");const paths:string[]=[];
  for(const [file,kind] of [[image,"image"],[video,"video"]] as const){if(!file)continue;
   const safe=file.name.replace(/[^a-zA-Z0-9._-]/g,"-").slice(-90),path=user.id+"/"+crypto.randomUUID()+"-"+kind+"-"+safe;
   const{error:uploadError}=await supabase.storage.from("creator-promo").upload(path,file,{contentType:file.type,upsert:false});
   if(uploadError){if(paths.length)await supabase.storage.from("creator-promo").remove(paths);setError("Promo media upload failed: "+uploadError.message);setBusy(false);return}paths.push(path);
  }
  const imagePath=image?paths[0]:null,videoPath=video?paths[image?1:0]:null;
  const{error:insertError}=await supabase.from("creator_promo_materials").insert({title:title.trim(),instructions:instructions.trim(),suggested_copy:copy.trim(),image_path:imagePath,video_path:videoPath,created_by:user.id});
  if(insertError){if(paths.length)await supabase.storage.from("creator-promo").remove(paths);setError("The material was uploaded but could not be published.");}
  else{setTitle("");setInstructions("");setCopy("");setImage(null);setVideo(null);setMessage("Creator promo material published.");await load()}
  setBusy(false);
 }
 async function toggle(row:Material){
  if(!supabase)return;setBusy(true);setError("");const{error:e}=await supabase.from("creator_promo_materials").update({is_active:!row.is_active,updated_at:new Date().toISOString()}).eq("id",row.id);
  if(e)setError("Material status could not be changed.");else await load();setBusy(false);
 }
 async function remove(row:Material){
  if(!supabase||!confirm("Delete this promo material?"))return;setBusy(true);setError("");
  const{error:e}=await supabase.from("creator_promo_materials").delete().eq("id",row.id);
  if(e)setError("Material could not be deleted.");else{const paths=[row.image_path,row.video_path].filter(Boolean) as string[];if(paths.length)await supabase.storage.from("creator-promo").remove(paths);await load()}
  setBusy(false);
 }
 return <main className="formPage"><Link href="/admin" className="back">← Admin dashboard</Link><div className="formCard wide"><span className="eyebrow">ADMIN · CREATOR ONBOARDING</span><h1>Creator welcome <em>promo kit.</em></h1><p>Upload the official image and/or video, give creators the posting instructions and suggested copy. Active materials appear on the mandatory Creator verification page.</p>
 {error&&<div className="successBox" role="alert">{error}</div>}{message&&<div className="successBox">{message}</div>}
 <section className="quick"><h2>Add promotional material</h2><form onSubmit={save}><label>Material title</label><input className="textInput" required maxLength={120} value={title} onChange={e=>setTitle(e.target.value)} placeholder="e.g. Introducing AdBridge"/><label>Posting instructions</label><textarea value={instructions} onChange={e=>setInstructions(e.target.value)} placeholder="Tell creators what the post should show or explain."/><label>Suggested caption / copy</label><textarea value={copy} onChange={e=>setCopy(e.target.value)} placeholder="Suggested words creators can use in their public post."/><label>Promo image (JPG, PNG or WebP · max 100 MB)</label><input className="textInput" type="file" accept="image/jpeg,image/png,image/webp" onChange={e=>choose(e.target.files?.[0]||null,"image")}/>{image&&<small>{image.name}</small>}<label>Promo video (MP4 · max 100 MB)</label><input className="textInput" type="file" accept="video/mp4" onChange={e=>choose(e.target.files?.[0]||null,"video")}/>{video&&<small>{video.name}</small>}<button className="primary fullButton" disabled={busy}>{busy?"Uploading…":"Publish promo material →"}</button></form></section>
 <section className="quick"><h2>Published materials</h2>{loading?<p>Loading…</p>:rows.length?rows.map(row=><article className="infoBox" key={row.id}><div className="choiceRow"><b>{row.title}</b><strong>{row.is_active?"ACTIVE":"HIDDEN"}</strong></div><p>{row.instructions||"No special instructions."}</p><p>{row.suggested_copy||"No suggested copy."}</p><small>{row.image_path?"Image attached · ":""}{row.video_path?"Video attached":""}</small><div className="choiceRow"><button className="secondary" disabled={busy} onClick={()=>void toggle(row)}>{row.is_active?"Hide material":"Activate material"}</button><button className="secondary" disabled={busy} onClick={()=>void remove(row)}>Delete</button></div></article>):<p>No promo material uploaded yet.</p>}</section>
 </div></main>;
}