"use client";
import Link from "next/link";
import {useCallback,useEffect,useMemo,useRef,useState} from "react";
import {supabase} from "@/lib/supabase";
type Profile={id:string;display_name:string|null;email:string|null;role:string;platform:string|null;verified:boolean|null;created_at:string};
type Summary={creators:number;verified_creators:number;advertisers:number;total:number};
type Result={users:Profile[];total_filtered:number;offset:number;page_size:number;summary:Summary};
const PAGE=50;
export default function Users(){
 const [users,setUsers]=useState<Profile[]>([]),[summary,setSummary]=useState<Summary|null>(null),[filter,setFilter]=useState("all"),[query,setQuery]=useState(""),[loading,setLoading]=useState(true),[refreshing,setRefreshing]=useState(false),[selected,setSelected]=useState<Profile|null>(null),[busy,setBusy]=useState(false),[message,setMessage]=useState(""),[error,setError]=useState(""),[offset,setOffset]=useState(0),[total,setTotal]=useState(0);
 const requestSeq=useRef(0);
 const load=useCallback(async(nextOffset=0,initial=false)=>{
  const seq=++requestSeq.current;
  if(!supabase){setError("Database connection is not ready.");setLoading(false);setRefreshing(false);return}
  initial?setLoading(true):setRefreshing(true);setError("");
  const{data,error:e}=await supabase.rpc("admin_list_profiles_page",{p_role_filter:filter,p_search:query.trim(),p_offset:nextOffset});
  if(seq!==requestSeq.current)return;
  if(e){setError("Could not load users. Check administrator access and migration status.");setLoading(false);setRefreshing(false);return}
  const result=data as Result;
  if(!result||!Array.isArray(result.users)||!result.summary){setError("The directory returned an invalid response.");setLoading(false);setRefreshing(false);return}
  setUsers(result.users);setSummary(result.summary);setTotal(result.total_filtered);setOffset(result.offset);setLoading(false);setRefreshing(false);
 },[filter,query]);
 useEffect(()=>{void load(0,true)},[load]);
 const filtered=useMemo(()=>users,[users]);
 async function changeRole(role:string){if(!supabase||!selected)return;setBusy(true);setError("");const{error:e}=await supabase.rpc("admin_set_profile_role",{p_user_id:selected.id,p_role:role});if(e)setError("Could not update this user.");else{setMessage("User role updated.");setSelected(null);await load(offset)}setBusy(false)}
 async function toggleVerified(){if(!supabase||!selected)return;setBusy(true);setError("");const next=!selected.verified;const{error:e}=await supabase.rpc("admin_set_creator_verified",{p_creator_id:selected.id,p_verified:next});if(e)setError("Could not update verification.");else{setMessage(next?"Creator verified.":"Creator verification removed.");setSelected(null);await load(offset)}setBusy(false)}
 const pages=Math.max(1,Math.ceil(total/PAGE));
 return <main className="formPage"><Link href="/admin" className="back">← Admin</Link><div className="formCard wide"><span className="eyebrow">ADMIN · USERS</span><h1>People on <em>AdBridge.</em></h1><p>Search and manage marketplace accounts. Results are paginated server-side.</p>
 <div className="choiceRow"><button className="secondary" type="button" onClick={()=>void load(offset)} disabled={loading||refreshing||busy}>{refreshing?"Refreshing…":"Refresh users"}</button></div>
 <div className="statsGrid"><div><b>Creators</b><strong>{summary?.creators??"—"}</strong></div><div><b>Verified creators</b><strong>{summary?.verified_creators??"—"}</strong></div><div><b>Advertisers</b><strong>{summary?.advertisers??"—"}</strong></div><div><b>Total accounts</b><strong>{summary?.total??"—"}</strong></div></div>
 <form onSubmit={e=>{e.preventDefault();void load(0)}}><input className="textInput" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search name, email, platform or ID"/><div className="choices compact">{["all","creator","advertiser"].map(x=><button type="button" key={x} className={filter===x?"selected":""} onClick={()=>{setFilter(x);setOffset(0)}}>{x}</button>)}</div><button type="submit" className="secondary" disabled={loading||refreshing}>Search</button></form>
 {error&&<div className="successBox" role="alert">{error}</div>}{message&&<div className="successBox" role="status">✓ {message}</div>}
 {loading?<div className="successBox">Loading users…</div>:<div className="opps">{filtered.map(u=><article key={u.id}><b>{u.role==="publisher"?"CREATOR":String(u.role||"user").toUpperCase()}</b><h3>{u.display_name||"Unnamed user"}</h3><p>{u.email||"No email"} · {u.platform||"Platform not set"}</p><small>{["creator","publisher"].includes(u.role)?(u.verified?"✓ Verified":"Not verified")+" · ":""}Joined {new Date(u.created_at).toLocaleString()} · ID {u.id}</small><button className="secondary" onClick={()=>setSelected(u)}>Manage user</button></article>)}{!filtered.length&&<div className="successBox">No users match this page's search.</div>}</div>}
 <div className="choiceRow"><span>Showing {total?offset+1:0}–{Math.min(offset+users.length,total)} of {total}</span><button className="secondary" disabled={offset===0||loading||refreshing} onClick={()=>void load(Math.max(0,offset-PAGE))}>Previous</button><span>Page {Math.floor(offset/PAGE)+1} of {pages}</span><button className="secondary" disabled={offset+PAGE>=total||loading||refreshing} onClick={()=>void load(offset+PAGE)}>Next</button></div>
 {selected&&<div className="infoBox"><h2>{selected.display_name||"User"}</h2><p>{selected.email||"No email"} · {selected.id}</p><label>Change role</label><div className="choices compact"><button className={selected.role==="creator"?"selected":""} disabled={busy} onClick={()=>changeRole("creator")}>Creator</button><button className={selected.role==="advertiser"?"selected":""} disabled={busy} onClick={()=>changeRole("advertiser")}>Advertiser</button></div>{selected.role==="creator"&&<><label>Creator verification</label><button className={selected.verified?"selected secondary":"secondary"} disabled={busy} onClick={toggleVerified}>{selected.verified?"✓ Verified — remove verification":"Verify creator"}</button></>}<button className="secondary" disabled={busy} onClick={()=>setSelected(null)}>Close</button></div>}
 </div></main>
}
