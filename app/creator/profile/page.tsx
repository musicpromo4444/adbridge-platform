"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";

const platforms = ["TikTok", "Instagram", "YouTube", "Facebook", "X", "Snapchat", "LinkedIn"];
const countries = "AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW".split(" ");
const countryNames = new Intl.DisplayNames(["en"], { type: "region" });

export default function Profile() {
  const [name, setName] = useState("");
  const [platform, setPlatform] = useState("TikTok");
  const [bio, setBio] = useState("");
  const [countryCode, setCountryCode] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState("");

  useEffect(() => {
    let live = true;
    async function load() {
      if (!supabase) { setError("AdBridge database connection is not ready."); setLoading(false); return; }
      const { data: { user }, error: authError } = await supabase.auth.getUser();
      if (authError || !user) { window.location.href = "/login"; return; }
      const { data, error: queryError } = await supabase.from("profiles").select("display_name,platform,bio,role,country_code").eq("id", user.id).maybeSingle();
      if (!live) return;
      if (queryError) setError("Your creator profile could not be loaded. Please refresh.");
      else if (data?.role !== "creator") { window.location.href = "/"; return; }
      else { setName(data.display_name || ""); setPlatform(data.platform || "TikTok"); setBio(data.bio || ""); setCountryCode(data.country_code || ""); }
      setLoading(false);
    }
    void load();
    return () => { live = false; };
  }, []);

  async function save() {
    if (!supabase) { setError("AdBridge database connection is not ready."); return; }
    if (!name.trim()) { setError("Enter your creator name before saving."); return; }
    if (!countryCode) { setError("Choose your country so AdBridge can show campaigns targeted to your location."); return; }
    setSaving(true); setError(""); setSaved("");
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) { setError("Your session expired. Please sign in again."); setSaving(false); return; }
    const { error: updateError } = await supabase.from("profiles").update({ display_name: name.trim(), platform, bio: bio.trim(), country_code: countryCode }).eq("id", user.id);
    if (updateError) setError("Profile save failed. Check your details and try again.");
    else setSaved("Creator profile updated.");
    setSaving(false);
  }

  return <main className="formPage"><Link href="/creator" className="back">← Creator Dashboard</Link><div className="formCard">
    <span className="eyebrow">CREATOR PROFILE</span><h1>Make your profile <em>ready.</em></h1>
    <p>Keep your public creator name, primary platform and bio current so advertisers can understand your profile.</p>
    {loading ? <div className="successBox">Loading profile…</div> : <>
      {error && <div className="successBox" role="alert">{error}</div>}
      {saved && <div className="successBox" role="status">✓ {saved}</div>}
      <label>Creator name</label><input className="textInput" value={name} onChange={e => setName(e.target.value)} placeholder="Your creator name" maxLength={100}/>
      <label>Country</label><select className="textInput" value={countryCode} onChange={e=>setCountryCode(e.target.value)}><option value="">Choose your country</option>{countries.map(code=><option key={code} value={code}>{countryNames.of(code) || code}</option>)}</select>
      <label>Main platform</label><div className="choices">{platforms.map(x=><button type="button" key={x} className={platform===x?"selected":""} onClick={()=>setPlatform(x)}>{x}</button>)}</div>
      <label>About you</label><textarea value={bio} onChange={e=>setBio(e.target.value)} placeholder="Tell advertisers what you create." maxLength={1000}/>
      <button className="primary" disabled={saving} onClick={()=>void save()}>{saving?"Saving…":"Save profile"}</button>
      <Link className="secondary" href="/creator/connections">Connect social accounts →</Link>
    </>}
  </div></main>;
}
