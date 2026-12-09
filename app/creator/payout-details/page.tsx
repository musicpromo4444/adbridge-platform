"use client";
import Link from "next/link";
import {useEffect,useState} from "react";
import {supabase} from "@/lib/supabase";

type Method="bank_transfer"|"mobile_money"|"wise"|"paypal";
type Bank={name:string;code:string;slug?:string|null};
type Details={payout_method?:Method;country_code?:string;currency_code?:string;account_holder?:string;bank_name?:string;account_number?:string;routing_code?:string;swift_bic?:string;iban?:string;mobile_money_provider?:string;mobile_number?:string;wise_email?:string;paypal_email?:string};
export default function PayoutDetails(){
 const[d,setD]=useState<Details>({payout_method:"bank_transfer",country_code:"NG",currency_code:"NGN"}),[banks,setBanks]=useState<Bank[]>([]),[loading,setLoading]=useState(true),[saving,setSaving]=useState(false),[message,setMessage]=useState(""),[error,setError]=useState("");
 useEffect(()=>{async function load(){if(!supabase){setError("Database connection is not ready.");setLoading(false);return}const{data:{user}}=await supabase.auth.getUser();if(!user){location.href="/login";return}const{data:profile}=await supabase.from("profiles").select("role").eq("id",user.id).maybeSingle();if(profile?.role!=="creator"){location.href=profile?.role==="advertiser"?"/advertiser":"/";return}const{data,error:e}=await supabase.rpc("get_creator_payout_method");if(e)setError(e.message);else if(data&&Object.keys(data).length)setD(old=>({...old,...data}));const{data:bankData}=await supabase.functions.invoke("paystack-banks");if(Array.isArray(bankData?.banks))setBanks(bankData.banks as Bank[]);setLoading(false)}void load()},[]);
 function set<K extends keyof Details>(key:K,value:Details[K]){setD(old=>({...old,[key]:value}))}
 async function save(){if(!supabase)return;if(d.payout_method==="bank_transfer"&&d.country_code==="NG"&&d.currency_code==="NGN"&&!d.routing_code){setError("Choose your Nigerian bank so AdBridge can send your withdrawal through Paystack.");return}setSaving(true);setError("");setMessage("");const{error:e}=await supabase.rpc("save_creator_payout_method",{
  p_payout_method:d.payout_method,p_country_code:d.country_code,p_currency_code:d.currency_code,
  p_account_holder:d.account_holder||null,p_bank_name:d.bank_name||null,p_account_number:d.account_number||null,
  p_routing_code:d.routing_code||null,p_swift_bic:d.swift_bic||null,p_iban:d.iban||null,
  p_mobile_money_provider:d.mobile_money_provider||null,p_mobile_number:d.mobile_number||null,
  p_wise_email:d.wise_email||null,p_paypal_email:d.paypal_email||null
 });if(e)setError(e.message||"Could not save payout details.");else setMessage("Your payout details were saved. Only you and authorised AdBridge administrators can access them.");setSaving(false)}
 return <main className="formPage"><Link href="/creator/earnings" className="back">← Earnings</Link><div className="formCard wide"><span className="eyebrow">CREATOR · PAYOUT PROFILE</span><h1>Where should we <em>pay you?</em></h1><p>Choose a payout destination. Nigerian NGN bank withdrawals can be sent through Paystack after the bank account name is verified. Enter the exact account holder name shown by your bank. International users can receive approved payments through SWIFT/IBAN bank transfer, Wise or PayPal.</p>
 {loading?<div className="successBox">Loading payout details…</div>:<>
 <label>Payout method</label><div className="choices compact">
 <button type="button" className={d.payout_method==="bank_transfer"?"selected":""} onClick={()=>set("payout_method","bank_transfer")}>Bank transfer · SWIFT / IBAN</button>
 <button type="button" className={d.payout_method==="wise"?"selected":""} onClick={()=>set("payout_method","wise")}>Wise</button>
 <button type="button" className={d.payout_method==="paypal"?"selected":""} onClick={()=>set("payout_method","paypal")}>PayPal</button>
 <button type="button" className={d.payout_method==="mobile_money"?"selected":""} onClick={()=>set("payout_method","mobile_money")}>Mobile money</button></div>
 <div className="statsGrid"><div><label>Country code (2 letters)</label><input className="textInput" maxLength={2} value={d.country_code||""} onChange={e=>set("country_code",e.target.value.toUpperCase())} placeholder="NG"/></div><div><label>Payout currency (3 letters)</label><input className="textInput" maxLength={3} value={d.currency_code||""} onChange={e=>set("currency_code",e.target.value.toUpperCase())} placeholder="USD"/></div></div>
 {d.payout_method==="bank_transfer"?<>
 <label>Account holder's full name</label><input className="textInput" autoComplete="name" value={d.account_holder||""} onChange={e=>set("account_holder",e.target.value)} placeholder="Name on bank account"/>
 {d.country_code==="NG"&&d.currency_code==="NGN"&&banks.length>0?<><label>Choose your bank (Paystack)</label><select className="textInput" value={d.routing_code||""} onChange={e=>{const bank=banks.find(x=>x.code===e.target.value);setD(old=>({...old,bank_name:bank?.name||"",routing_code:bank?.code||""}))}}><option value="">Select your bank</option>{banks.map(bank=><option key={bank.code} value={bank.code}>{bank.name}</option>)}</select></>:<><label>Bank name</label><input className="textInput" value={d.bank_name||""} onChange={e=>set("bank_name",e.target.value)} placeholder="Your bank"/></>}
 <label>Account number</label><input className="textInput" autoComplete="off" inputMode={d.country_code==="NG"?"numeric":"text"} maxLength={d.country_code==="NG"?10:34} value={d.account_number||""} onChange={e=>set("account_number",e.target.value)} placeholder="Bank account number"/>
 {d.country_code==="NG"&&d.currency_code==="NGN"?<><label>Paystack bank code</label><input className="textInput" value={d.routing_code||""} onChange={e=>set("routing_code",e.target.value)} placeholder="Select a bank above or enter its Paystack code"/><small>This code is required for automatic Nigerian bank payouts.</small></>:<><label>Routing / sort code (if required)</label><input className="textInput" value={d.routing_code||""} onChange={e=>set("routing_code",e.target.value)} placeholder="Optional"/></>}
 <label>SWIFT / BIC</label><input className="textInput" value={d.swift_bic||""} onChange={e=>set("swift_bic",e.target.value)} placeholder="Bank's SWIFT/BIC code"/>
 <label>IBAN (if your bank uses one)</label><input className="textInput" value={d.iban||""} onChange={e=>set("iban",e.target.value)} placeholder="Your IBAN"/>
 </>:d.payout_method==="wise"?<>
 <label>Wise account email</label><input className="textInput" type="email" autoComplete="email" value={d.wise_email||""} onChange={e=>set("wise_email",e.target.value)} placeholder="Email linked to your Wise account"/>
 </>:d.payout_method==="paypal"?<>
 <label>PayPal account email</label><input className="textInput" type="email" autoComplete="email" value={d.paypal_email||""} onChange={e=>set("paypal_email",e.target.value)} placeholder="Email linked to your PayPal account"/>
 </>:<>
 <label>Mobile money provider</label><input className="textInput" value={d.mobile_money_provider||""} onChange={e=>set("mobile_money_provider",e.target.value)} placeholder="Provider name"/>
 <label>Mobile money number</label><input className="textInput" value={d.mobile_number||""} onChange={e=>set("mobile_number",e.target.value)} placeholder="Include country code"/>
 </>}
 <div className="infoBox"><b>Privacy and payment handling</b><p>Your payout destination is private and is not displayed publicly. AdBridge administrators can access it only to process and verify withdrawals. Saving details does not itself initiate a transfer. A flat $1 fee is deducted from each withdrawal. Nigerian NGN bank transfers use Paystack; international payouts are processed manually.</p></div>
 {error&&<div className="successBox">{error}</div>}{message&&<div className="successBox">✓ {message}</div>}
 <button className="primary" disabled={saving} onClick={save}>{saving?"Saving…":"Save payout details →"}</button>
 </>}</div></main>
}