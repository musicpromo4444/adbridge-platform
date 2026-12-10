"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { supabase } from "@/lib/supabase";

const formats = [
  ["web","Web","Website / browser"],["web_app","Web App","Web application"],["android_app","Android App","Android application"],["ios_app","iOS App","iPhone / iPad application"],
  ["social_post","Social Post","Feed / timeline post"],["social_story","Social Story","Story placement"],["social_reel","Social Reel","Short vertical reel"],["social_video","Social Video","Video placement"],
  ["web_banner","Web Banner","Website banner"],["web_native","Web Native","Native website placement"],["web_interstitial","Web Interstitial","Full-screen web ad"],["web_video","Web Video","Website video"],
  ["app_banner","App Banner","In-app banner"],["app_native","App Native","Native in-app placement"],["app_interstitial","App Interstitial","Full-screen in-app ad"],["app_video","App Video","In-app video"],["app_rewarded_video","Rewarded Video","Rewarded video placement"]
];
const platforms = [
  ["instagram","Instagram"],["tiktok","TikTok"],["youtube","YouTube"],["facebook","Facebook"],["x","X"],["snapchat","Snapchat"],["linkedin","LinkedIn"],
  ["website","Website"],["web_app","Web App"],["android_app","Android App"],["ios_app","iOS App"]
];
const allowedTypes = ["image/jpeg","image/png","image/webp","video/mp4","application/pdf"];
const maxFileBytes = 100 * 1024 * 1024;
const countries = "AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW".split(" ");
const countryNames = new Intl.DisplayNames(["en"], { type: "region" });

export default function Details() {
  const p = useSearchParams();
  const router = useRouter();
  const goal = p.get("goal") || "video";
  const initialPlatforms = p.get("platforms")?.split(",").filter(Boolean) || ["tiktok"];
  const initialFormats = p.get("formats")?.split(",").filter(Boolean) || (
    initialPlatforms.some(id => ["instagram","tiktok","youtube","facebook","x","snapchat","linkedin"].includes(id))
      ? ["social_post"]
      : initialPlatforms.some(id => ["android_app","ios_app"].includes(id))
        ? ["app_banner"]
        : ["web_banner"]
  );
  const [name, setName] = useState(p.get("name") || "");
  const [targetCountry, setTargetCountry] = useState(p.get("targetCountry") || "NG");
  const [instructions, setInstructions] = useState(p.get("instructions") || "");
  const [assets, setAssets] = useState<string[]>(p.get("assets")?.split(",").filter(Boolean) || []);
  const [destination, setDestination] = useState(p.get("destination") || "");
  const [selectedFormats, setSelectedFormats] = useState<string[]>(initialFormats);
  const [selectedPlatforms, setSelectedPlatforms] = useState<string[]>(initialPlatforms);
  const [files, setFiles] = useState<File[]>([]);
  const [existingAssetPaths, setExistingAssetPaths] = useState<string[]>(p.get("assetPaths")?.split(",").map(x=>x.trim()).filter(Boolean) || []);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");

  const toggleAsset = (x: string) => setAssets(a => a.includes(x) ? a.filter(v => v !== x) : [...a, x]);
  const socialPlatformIds = ["instagram","tiktok","youtube","facebook","x","snapchat","linkedin"];
  function compatibleFormatIds(platformIds: string[]) {
    const all = platformIds.includes("all");
    const social = all || platformIds.some(id => socialPlatformIds.includes(id));
    const web = all || platformIds.some(id => ["website","web_app"].includes(id));
    const android = all || platformIds.includes("android_app");
    const ios = all || platformIds.includes("ios_app");
    return formats.filter(([id]) =>
      (id.startsWith("social_") && social) ||
      ((id === "web" && (all || platformIds.includes("website"))) || (id.startsWith("web_") && id !== "web_app" && web)) ||
      (id === "web_app" && (all || platformIds.includes("web_app"))) ||
      (id === "android_app" && android) ||
      (id === "ios_app" && ios) ||
      (id.startsWith("app_") && (android || ios))
    ).map(([id]) => id);
  }
  const compatibleFormats = formats.filter(([id]) => compatibleFormatIds(selectedPlatforms).includes(id));
  const toggleFormat = (x: string) => setSelectedFormats(a => a.includes(x) ? a.filter(v => v !== x) : [...a, x]);
  const togglePlatform = (x: string) => {
    const next = selectedPlatforms.includes(x) ? selectedPlatforms.filter(v => v !== x) : [...selectedPlatforms, x];
    setSelectedPlatforms(next);
    const allowed = new Set(compatibleFormatIds(next));
    setSelectedFormats(current => current.filter(format => allowed.has(format)));
  };
  const allFormatsSelected = compatibleFormats.length > 0 && compatibleFormats.every(([id]) => selectedFormats.includes(id));
  const allPlatforms = selectedPlatforms.length === platforms.length;

  function chooseFiles(fileList: FileList | null) {
    if (!fileList) return;
    const picked = Array.from(fileList);
    if (existingAssetPaths.length + picked.length > 5) { setFiles([]); setError("A campaign can have up to 5 files total. Remove previously uploaded files or continue without adding more."); return; }
    const invalid = picked.find(file => !allowedTypes.includes(file.type) || file.size > maxFileBytes);
    if (invalid) { setFiles([]); setError("Files must be JPG, PNG, WebP, MP4 or PDF, and each file must be 100 MB or smaller."); return; }
    setFiles(picked);
    setError("");
  }

  async function removeExistingFiles() {
    if (!supabase) { setError("Storage connection is not available."); return; }
    if (!existingAssetPaths.length) return;
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) { window.location.href = "/login"; return; }
    if (existingAssetPaths.some(path => !path.startsWith(user.id + "/") || path.includes("..") || path.startsWith("/"))) {
      setError("Uploaded files could not be validated for your account.");
      return;
    }
    const { error: removeError } = await supabase.storage.from("campaign-assets").remove(existingAssetPaths);
    if (removeError) { setError(removeError.message || "Previously uploaded campaign files could not be removed."); return; }
    setExistingAssetPaths([]);
    setError("");
  }

  async function continueToPayment() {
    if (!existingAssetPaths.length && !files.length) { setError("Upload at least one campaign image, video or PDF before continuing."); return; }
    if (!selectedPlatforms.length || !selectedFormats.length) { setError("Choose at least one platform and one compatible delivery format."); return; }
    if (selectedFormats.some(format => !compatibleFormatIds(selectedPlatforms).includes(format))) { setError("One or more selected formats do not match your chosen platforms. Review the delivery formats and try again."); return; }
    if (!name.trim() || !instructions.trim()) { setError("Add a campaign name and clear partner instructions."); return; }
    if (!destination.trim() || !/^https?:\/\//i.test(destination.trim())) { setError("Add a valid website or app destination URL for creators to promote."); return; }
    setError("");
    setUploading(true);
    const uploadedPaths: string[] = [];
    if (files.length) {
      if (!supabase) { setError("AdBridge storage is not connected."); setUploading(false); return; }
      const { data: { user }, error: authError } = await supabase.auth.getUser();
      if (authError || !user) { window.location.href = "/login"; return; }
      for (const file of files) {
        const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "-").slice(-100);
        const path = user.id + "/" + crypto.randomUUID() + "-" + safeName;
        const { error: uploadError } = await supabase.storage.from("campaign-assets").upload(path, file, { contentType: file.type, upsert: false });
        if (uploadError) {
          if (uploadedPaths.length) await supabase.storage.from("campaign-assets").remove(uploadedPaths);
          setError(uploadError.message || "A campaign file could not be uploaded.");
          setUploading(false);
          return;
        }
        uploadedPaths.push(path);
      }
    }
    const params = new URLSearchParams({
      goal,
      targetCountry,
      platforms: selectedPlatforms.join(","),
      name: name.trim(),
      instructions: instructions.trim(),
      assets: assets.join(","),
      destination: destination.trim(),
      formats: selectedFormats.join(","),
      assetPaths: [...existingAssetPaths, ...uploadedPaths].join(",")
    });
    setUploading(false);
    router.push("/advertiser/new/payment?" + params.toString());
  }

  return (
    <main className="formPage">
      <Link href={"/advertiser/new?goal=" + encodeURIComponent(goal)} className="back">← Back</Link>
      <div className="formCard wide">
        <span className="eyebrow">STEP 2 OF 5</span>
        <h1>Tell AdBridge exactly <em>where and how to deliver it.</em></h1>
        <p>Set your campaign brief, target platforms and ad placements. Creators only receive compatible opportunities.</p>

        <label>Campaign name</label>
        <input className="textInput" value={name} onChange={e => setName(e.target.value)} placeholder="e.g. Summer product launch" />
        <label>Target country</label>
        <p className="fieldHint">For social creator-work campaigns, this matches creators in that country. For website and app performance campaigns, it targets the audience country for geo-verified delivery.</p>
        <select className="textInput" value={targetCountry} onChange={e => setTargetCountry(e.target.value)}>
          {countries.map(code => <option key={code} value={code}>{countryNames.of(code) || code}</option>)}
        </select>

        <label>What should the partner do?</label>
        <textarea value={instructions} onChange={e => setInstructions(e.target.value)} placeholder="Describe what should be shown, said, posted, linked or achieved." />

        <label>What can you provide?</label>
        <div className="choices compact">
          {["Product photos/video","Product or sample","Logo + brand assets","Website/app link"].map(x => (
            <button type="button" key={x} className={assets.includes(x) ? "selected" : ""} onClick={() => toggleAsset(x)}>{x}</button>
          ))}
        </div>

        <label>Upload campaign media and brand files</label>
        <p className="fieldHint">Upload up to 5 files: JPG, PNG, WebP, MP4 or PDF. Maximum 100 MB each. These files are shared with campaign partners by public asset links. Do not upload confidential or personal documents.</p>
        <input className="textInput" type="file" accept="image/jpeg,image/png,image/webp,video/mp4,application/pdf" multiple onChange={e => chooseFiles(e.target.files)} />
        {(files.length > 0 || existingAssetPaths.length > 0) && <div className="infoBox"><b>{existingAssetPaths.length + files.length} campaign file(s)</b>{existingAssetPaths.length > 0 && <><small>{existingAssetPaths.length} previously uploaded file(s) will be retained</small><button type="button" className="secondary" onClick={()=>void removeExistingFiles()} disabled={uploading}>Remove previously uploaded files</button></>}{files.map(file => <small key={file.name}>{file.name} · {(file.size / (1024 * 1024)).toFixed(1)} MB</small>)}</div>}

        <label>Target platforms</label>
        <p className="fieldHint">Choose one, several, or <b>All platforms</b>.</p>
        <div className="formatChoiceGrid">
          <button type="button" className={"formatChoice all " + (allPlatforms ? "selected" : "")} onClick={() => setSelectedPlatforms(allPlatforms ? [] : platforms.map(x => x[0]))}><strong>All platforms</strong><small>Social + Website + Web App + Android + iOS</small></button>
          {platforms.map(([id, title]) => <button type="button" key={id} className={"formatChoice " + (selectedPlatforms.includes(id) ? "selected" : "")} onClick={() => togglePlatform(id)}><strong>{title}</strong><small>{id.includes("app") ? "App inventory" : id === "website" ? "Website inventory" : "Social platform"}</small></button>)}
        </div>

        <label>Ad formats / placements</label>
        <p className="fieldHint">Only formats supported by your selected platforms are shown. Choose one, several, or all compatible formats.</p>
        <div className="formatChoiceGrid">
          <button type="button" className={"formatChoice all " + (allFormatsSelected ? "selected" : "")} onClick={() => setSelectedFormats(allFormatsSelected ? [] : compatibleFormats.map(x => x[0]))}><strong>All compatible formats</strong><small>Only formats available for your selected platforms</small></button>
          {compatibleFormats.map(([id, title, desc]) => <button type="button" key={id} className={"formatChoice " + (selectedFormats.includes(id) ? "selected" : "")} onClick={() => toggleFormat(id)}><strong>{title}</strong><small>{desc}</small></button>)}
        </div>

        <label>Website / app destination URL</label>
        <input type="url" required className="textInput" value={destination} onChange={e => setDestination(e.target.value)} placeholder="https://example.com" />
        <p className="fieldHint">Required for every campaign. Add the website, app or landing-page URL creators should promote.</p>

        {error && <div className="errorBox" role="alert">{error}</div>}
        <button type="button" className="primary" disabled={uploading || !selectedPlatforms.length || !selectedFormats.length} onClick={continueToPayment}>
          {uploading ? "Uploading campaign files…" : "Continue →"}
        </button>
      </div>
    </main>
  );
}
