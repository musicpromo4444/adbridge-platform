"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { supabase } from "@/lib/supabase";

const assetMap: Record<string, string> = {
  "Product photos/video": "product_media",
  "Product or sample": "sample",
  "Logo + brand assets": "brand_assets",
  "Website/app link": "website_app_link"
};
const platformNames: Record<string, string> = {
  instagram: "Instagram", tiktok: "TikTok", youtube: "YouTube", facebook: "Facebook",
  x: "X", snapchat: "Snapchat", linkedin: "LinkedIn", website: "Website",
  web_app: "Web App", android_app: "Android App", ios_app: "iOS App"
};
const formatNames: Record<string, string> = {
  web: "Web", web_app: "Web App", android_app: "Android App", ios_app: "iOS App",
  social_post: "Social Post", social_story: "Social Story", social_reel: "Social Reel",
  social_video: "Social Video", web_banner: "Web Banner", web_native: "Web Native",
  web_interstitial: "Web Interstitial", web_video: "Web Video", app_banner: "App Banner",
  app_native: "App Native", app_interstitial: "App Interstitial", app_video: "App Video",
  app_rewarded_video: "Rewarded Video"
};
const paymentNames: Record<string, string> = {
  cpm: "CPM · Pay per 1,000 views", cpc: "CPC · Pay per click",
  cpi: "CPI · Pay per install", cpa: "CPA · Pay per completed action",
  link_traffic: "Link traffic", product_placement: "Product placement",
  brand_mention: "Brand mention", partnership: "Partnership", job: "Creator post / job"
};

const countryNames = new Intl.DisplayNames(["en"], { type: "region" });

type FundingQuote = { gross_amount: number; platform_commission_rate: number; platform_fee_amount: number; net_delivery_budget: number };
type ExistingDraft = { id:string; name:string; goal:string; instructions:string|null; platform:string|null; payment_method:string|null; payment_rate:number|null; max_budget:number|null; desired_results:number|null; target_country:string|null; destination_url:string|null; status:string; funded_amount:number|null };

export default function Fund() {
  const p = useSearchParams();
  const verifyMode = p.get("verify") === "1";
  const campaignIdFromUrl = p.get("campaign") || "";
  const reference = p.get("reference") || p.get("trxref") || "";
  const existingDraftMode = !verifyMode && Boolean(campaignIdFromUrl);
  const verificationStarted = useRef(false);
  const [campaignId, setCampaignId] = useState("");
  const [existingDraft, setExistingDraft] = useState<ExistingDraft | null>(null);
  const [existingDraftPlatforms, setExistingDraftPlatforms] = useState<string[]>([]);
  const [existingDraftFormats, setExistingDraftFormats] = useState<string[]>([]);
  const [existingDraftAssets, setExistingDraftAssets] = useState<string[]>([]);
  const [existingDraftAssetCount, setExistingDraftAssetCount] = useState(0);
  const [existingDraftLoading, setExistingDraftLoading] = useState(existingDraftMode);
  const [saving, setSaving] = useState(false);
  const [paying, setPaying] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const [verified, setVerified] = useState(false);
  const [verifying, setVerifying] = useState(true);
  const [verificationAmount, setVerificationAmount] = useState<number | null>(null);
  const [verificationCommission, setVerificationCommission] = useState<number | null>(null);
  const [verificationNetDelivery, setVerificationNetDelivery] = useState<number | null>(null);
  const [fundingQuote, setFundingQuote] = useState<FundingQuote | null>(null);
  const [walletBalance, setWalletBalance] = useState<number | null>(null);
  const [walletLoading, setWalletLoading] = useState(true);
  const [walletPaying, setWalletPaying] = useState(false);
  const [walletFunded, setWalletFunded] = useState(false);

  const goal = p.get("goal") || "video";
  const targetCountry = p.get("targetCountry") || "NG";
  const platforms = p.get("platforms") || "tiktok";
  const method = p.get("method") || "job";
  const formats = p.get("formats") || "web";
  const name = p.get("name") || "Untitled campaign";
  const instructions = p.get("instructions") || "";
  const assets = p.get("assets") || "";
  const destination = p.get("destination") || "";
  const assetPaths = p.get("assetPaths") || "";
  const rate = p.get("rate") || "0";
  const budget = p.get("budget") || "0";
  const results = p.get("results") || "0";

  const selectedPlatforms = platforms.split(",").map(x => x.trim()).filter(x => platformNames[x]);
  const selectedFormats = formats.split(",").map(x => x.trim()).filter(x => formatNames[x]);
  const selectedAssets = assets.split(",").map(x => x.trim()).filter(x => assetMap[x]);
  const numericRate = Number(rate);
  const numericBudget = Number(budget);
  const numericResults = Number(results.replaceAll(",", ""));

  useEffect(() => {
    let active = true;
    async function loadWallet() {
      if (!supabase) { setWalletLoading(false); return; }
      const { data, error: walletError } = await supabase.rpc("get_my_advertiser_wallet_summary");
      if (!active) return;
      if (!walletError) setWalletBalance(Number(data?.balance || 0));
      setWalletLoading(false);
    }
    void loadWallet();
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!existingDraftMode) return;
    let cancelled = false;
    setExistingDraftLoading(true);
    async function loadExistingDraft() {
      if (!supabase) { setError("AdBridge database is not connected."); setExistingDraftLoading(false); return; }
      const { data: { user }, error: authError } = await supabase.auth.getUser();
      if (authError || !user) { window.location.href = "/login"; return; }
      const { data: profile } = await supabase.from("profiles").select("role").eq("id", user.id).maybeSingle();
      if (profile?.role !== "advertiser") { window.location.href = "/"; return; }
      const { data, error: draftError } = await supabase.from("campaigns")
        .select("id,name,goal,instructions,platform,payment_method,payment_rate,max_budget,desired_results,target_country,status,funded_amount")
        .eq("id", campaignIdFromUrl).eq("advertiser_id", user.id).maybeSingle();
      if (cancelled) return;
      if (draftError || !data) { setError("We couldn't find this campaign draft."); setExistingDraftLoading(false); return; }
      if (data.status !== "draft" || Number(data.funded_amount || 0) > 0) { setError("This campaign is no longer an unfunded draft. Open your campaign list to check its current status."); setExistingDraftLoading(false); return; }
      if (!data.target_country) { setError("This older draft needs a target country before it can be funded. Open Edit draft and choose a country first."); setExistingDraftLoading(false); return; }
      const [platformResult, formatResult, assetResult, destinationResult] = await Promise.all([
        supabase.from("campaign_platforms").select("platform").eq("campaign_id", data.id).eq("enabled", true),
        supabase.from("campaign_formats").select("format").eq("campaign_id", data.id),
        supabase.from("campaign_assets").select("asset_type,asset_url").eq("campaign_id", data.id),
        supabase.from("campaign_destination_urls").select("target_url").eq("campaign_id", data.id).maybeSingle()
      ]);
      if (cancelled) return;
      if (platformResult.error || formatResult.error || assetResult.error || destinationResult.error) {
        setError("Your saved campaign details could not be fully loaded. Open the draft editor and try again.");
        setExistingDraftLoading(false);
        return;
      }
      const assetLabels: Record<string, string> = {
        product_media: "Product photos/video",
        sample: "Product or sample",
        brand_assets: "Logo + brand assets",
        website_app_link: "Website/app link"
      };
      setExistingDraftPlatforms((platformResult.data || []).map(row => row.platform));
      setExistingDraftFormats((formatResult.data || []).map(row => row.format));
      setExistingDraftAssets(Array.from(new Set((assetResult.data || []).map(row => assetLabels[row.asset_type]).filter(Boolean))));
      setExistingDraftAssetCount((assetResult.data || []).filter(row => !!row.asset_url).length);
      setExistingDraft({ ...data, destination_url: destinationResult.data?.target_url || null } as ExistingDraft);
      setCampaignId(data.id);
      setSaved(true);
      setExistingDraftLoading(false);
    }
    void loadExistingDraft();
    return () => { cancelled = true; };
  }, [existingDraftMode, campaignIdFromUrl]);

  useEffect(() => {
    if (!verifyMode || verificationStarted.current) return;
    verificationStarted.current = true;

    async function verify() {
      if (!campaignIdFromUrl || !reference) {
        setError("The Paystack return link is missing its campaign or transaction reference. Check billing history before attempting another payment.");
        setVerifying(false);
        return;
      }
      if (!supabase) {
        setError("AdBridge could not connect to its payment verification service.");
        setVerifying(false);
        return;
      }
      const { data: { user }, error: authError } = await supabase.auth.getUser();
      if (authError || !user) {
        setError("Sign in to the advertiser account that started this payment, then reopen this verification link.");
        setVerifying(false);
        return;
      }
      const { data, error: invokeError } = await supabase.functions.invoke("verify-campaign-payment", {
        body: { campaign_id: campaignIdFromUrl, reference }
      });
      if (invokeError || data?.error || data?.success !== true) {
        setError(data?.error || invokeError?.message || "Paystack has not confirmed this payment. Your campaign remains unfunded.");
        setVerifying(false);
        return;
      }
      setVerificationAmount(typeof data.amount === "number" ? data.amount : null);
      setVerificationCommission(typeof data.platform_fee_amount === "number" ? data.platform_fee_amount : null);
      setVerificationNetDelivery(typeof data.net_delivery_budget === "number" ? data.net_delivery_budget : null);
      setVerified(true);
      setVerifying(false);
    }
    void verify();
  }, [verifyMode, campaignIdFromUrl, reference]);

  async function createCampaign() {
    const client = supabase;
    if (!client) { setError("Database connection is not ready."); return; }
    const { data: { user }, error: authError } = await client.auth.getUser();
    if (authError || !user) { window.location.href = "/login"; return; }
    if (!name.trim() || !instructions.trim()) { setError("Campaign name and clear partner instructions are required."); return; }
    if (!selectedPlatforms.length || !selectedFormats.length) { setError("Choose at least one supported platform and delivery format."); return; }
    if (!Number.isFinite(numericRate) || numericRate <= 0) { setError("Enter a payment rate or agreed fee greater than zero."); return; }
    if (!Number.isFinite(numericBudget) || numericBudget <= 0) { setError("Enter a maximum campaign budget greater than zero."); return; }
    if (!Number.isInteger(numericResults) || numericResults <= 0) { setError("Enter a whole-number target result greater than zero."); return; }
    if (numericBudget < numericRate && method !== "cpm") { setError("The maximum budget should be at least as large as the agreed rate or fee."); return; }
    if (!destination.trim() || !/^https?:\/\//i.test(destination.trim())) {
      setError("Add a valid website, app or landing-page destination URL for creators to promote.");
      return;
    }

    const uploadedPaths = assetPaths.split(",").map(path => path.trim()).filter(Boolean);
    if (!uploadedPaths.length) { setError("Upload at least one campaign image, video or PDF before funding."); return; }
    if (uploadedPaths.length > 5 || uploadedPaths.some(path =>
      !path.startsWith(user.id + "/") || path.includes("..") || path.startsWith("/")
    )) {
      setError("One or more uploaded files are invalid or do not belong to your account. Return to campaign details and upload them again.");
      return;
    }

    const uploadedUrls = uploadedPaths.map(path =>
      client.storage.from("campaign-assets").getPublicUrl(path).data.publicUrl
    );
    setSaving(true);
    setError("");
    const { data, error: createError } = await client.rpc("create_advertiser_campaign", {
      p_name: name.trim(),
      p_goal: goal,
      p_instructions: instructions.trim(),
      p_platforms: selectedPlatforms,
      p_formats: selectedFormats,
      p_payment_method: method,
      p_payment_rate: numericRate,
      p_max_budget: numericBudget,
      p_desired_results: numericResults,
      p_destination_url: destination.trim() || null,
      p_asset_types: selectedAssets.map(asset => assetMap[asset]),
      p_asset_urls: uploadedUrls,
      p_target_country: targetCountry
    });
    if (createError || !data?.campaign_id) {
      setError(createError?.message || "We couldn't create the campaign. Please check the details and try again.");
      setSaving(false);
      return;
    }
    setCampaignId(data.campaign_id);
    setSaved(true);
    setSaving(false);
  }

  async function pay() {
    if (!supabase || !campaignId) return;
    setPaying(true);
    setError("");
    if (!fundingQuote) {
      const { data, error: invokeError } = await supabase.functions.invoke("start-campaign-payment", {
        body: { campaign_id: campaignId, preview: true }
      });
      if (invokeError || data?.error) {
        setError(data?.error || invokeError?.message || "Funding terms could not be calculated.");
        setPaying(false);
        return;
      }
      setFundingQuote({
        gross_amount: Number(data.gross_amount),
        platform_commission_rate: Number(data.platform_commission_rate),
        platform_fee_amount: Number(data.platform_fee_amount),
        net_delivery_budget: Number(data.net_delivery_budget)
      });
      setPaying(false);
      return;
    }
    const { data, error: invokeError } = await supabase.functions.invoke("start-campaign-payment", {
      body: { campaign_id: campaignId, expected_quote: fundingQuote }
    });
    if (data?.terms_changed) {
      setFundingQuote({
        gross_amount: Number(data.gross_amount),
        platform_commission_rate: Number(data.platform_commission_rate),
        platform_fee_amount: Number(data.platform_fee_amount),
        net_delivery_budget: Number(data.net_delivery_budget)
      });
      setError("Funding terms changed. Review the updated commission and delivery budget before continuing.");
      setPaying(false);
      return;
    }
    if (invokeError || data?.error) {
      setError(data?.error || invokeError?.message || "Payment could not be started.");
      setPaying(false);
      return;
    }
    if (data?.authorization_url) {
      window.location.href = data.authorization_url;
      return;
    }
    setError("The payment provider did not return a secure checkout URL.");
    setPaying(false);
  }

  async function payWithWallet() {
    if (!supabase || !campaignId) return;
    setWalletPaying(true);
    setError("");
    if (!fundingQuote) {
      const { data, error: invokeError } = await supabase.functions.invoke("start-campaign-payment", {
        body: { campaign_id: campaignId, preview: true }
      });
      if (invokeError || data?.error) {
        setError(data?.error || invokeError?.message || "Funding terms could not be calculated.");
        setWalletPaying(false);
        return;
      }
      setFundingQuote({
        gross_amount: Number(data.gross_amount),
        platform_commission_rate: Number(data.platform_commission_rate),
        platform_fee_amount: Number(data.platform_fee_amount),
        net_delivery_budget: Number(data.net_delivery_budget)
      });
      setWalletPaying(false);
      return;
    }
    const { data, error: walletError } = await supabase.rpc("pay_campaign_from_wallet", {
      p_campaign_id: campaignId,
      p_expected_quote: fundingQuote
    });
    if (walletError || data?.error) {
      setError(data?.error || walletError?.message || "Wallet payment could not be completed.");
      setWalletPaying(false);
      return;
    }
    if (data?.terms_changed) {
      setFundingQuote({
        gross_amount: Number(data.gross_amount),
        platform_commission_rate: Number(data.platform_commission_rate),
        platform_fee_amount: Number(data.platform_fee_amount),
        net_delivery_budget: Number(data.net_delivery_budget)
      });
      setError("Funding terms changed. Review the updated commission and delivery budget before confirming.");
      setWalletPaying(false);
      return;
    }
    if (data?.insufficient_balance) {
      setWalletBalance(Number(data.wallet_balance));
      setError("Your wallet has ₦" + Number(data.wallet_balance).toLocaleString("en-NG") + " available, but this campaign needs ₦" + Number(data.required_amount).toLocaleString("en-NG") + ". Use Paystack or add wallet credit first.");
      setWalletPaying(false);
      return;
    }
    if (data?.ok) {
      setWalletBalance(Number(data.wallet_balance));
      setWalletFunded(true);
      setSaved(true);
      setWalletPaying(false);
      return;
    }
    setError("Wallet payment could not be confirmed. Refresh your wallet and campaign status before trying again.");
    setWalletPaying(false);
  }

  if (verifyMode) {
    return (
      <main className="formPage">
        <div className="formCard wide">
          <span className="eyebrow">CAMPAIGN PAYMENT · STEP 5 OF 5</span>
          {verifying && <><h1>Verifying your <em>payment.</em></h1><div className="successBox" role="status">Confirming the transaction directly with Paystack. Please keep this page open.</div><p>AdBridge does not mark a campaign funded from a browser redirect alone.</p></>}
          {!verifying && verified && <><h1>Campaign <em>funded.</em></h1><div className="successBox" role="status"><b>Payment confirmed</b><p>Paystack has confirmed your transaction and AdBridge has recorded the funding.</p>{verificationAmount !== null && <p>Confirmed amount: ₦{verificationAmount.toLocaleString("en-NG")}</p>}</div><p>Your campaign is saved and will follow AdBridge's activation and review process before delivery begins.</p><div className="choiceRow"><Link className="primary" href={"/advertiser/results?campaign=" + encodeURIComponent(campaignIdFromUrl)}>View campaign →</Link><Link className="secondary" href="/advertiser">Advertiser dashboard</Link></div></>}
          {!verifying && !verified && <><h1>Payment <em>not confirmed yet.</em></h1><div className="errorBox" role="alert">{error}</div><p>If money was deducted, do not pay again immediately. Check your billing history or contact support with your Paystack reference.</p><div className="choiceRow"><Link className="primary" href="/advertiser/billing">Check billing history →</Link><Link className="secondary" href="/advertiser">Back to dashboard</Link></div></>}
        </div>
      </main>
    );
  }

  const displayPlatforms = existingDraft
    ? (existingDraftPlatforms.length ? existingDraftPlatforms : existingDraft.platform ? existingDraft.platform.split(",").filter(Boolean) : [])
    : selectedPlatforms;
  const displayFormats = existingDraft ? existingDraftFormats : selectedFormats;
  const displayAssets = existingDraft ? existingDraftAssets : selectedAssets;
  const displayGoal = existingDraft?.goal || goal;
  const displayInstructions = existingDraft?.instructions || instructions;
  const displayDestination = existingDraft?.destination_url || destination;
  const displayMethod = existingDraft?.payment_method || method;
  const displayRate = Number(existingDraft?.payment_rate ?? numericRate);
  const displayBudget = Number(existingDraft?.max_budget ?? numericBudget);
  const displayResults = Number(existingDraft?.desired_results ?? numericResults);
  const displayCountry = existingDraft?.target_country || targetCountry;
  const displayCountryName = countryNames.of(displayCountry) || displayCountry;
  const displayName = existingDraft?.name || name;
  const platformLabels = displayPlatforms.map(x => platformNames[x] || x).join(" · ");
  const formatLabels = displayFormats.map(x => formatNames[x] || x).join(" · ");

  return (
    <main className="formPage">
      <Link href={existingDraftMode ? "/advertiser/campaigns/" + campaignIdFromUrl + "/edit" : "/advertiser/new/payment?" + new URLSearchParams({goal,targetCountry,platforms,method,name,instructions,assets,destination,formats,assetPaths,rate,budget,results}).toString()} className="back">{existingDraftMode ? "← Edit saved draft" : "← Payment settings"}</Link>
      <div className="formCard wide">
        <span className="eyebrow">STEP 4 OF 5</span>
        <h1>Review and <em>fund your campaign.</em></h1>
        <p>Check the complete brief and commercial terms before creating your draft. Nothing is published and no money is collected until you complete secure checkout.</p>
        <div className="summary">
          <b>{displayName}</b>
          <span>Target country: {displayCountryName}</span>
          <span>Campaign objective: {displayGoal.replaceAll("_", " ")}</span>
          <span>Partner instructions: {displayInstructions || "Not provided"}</span>
          <span>Target platforms: {platformLabels || "None selected"}</span>
          <span>Delivery formats: {formatLabels || "None selected"}</span>
          <span>Brand resources: {displayAssets.join(" · ") || "No additional resources selected"}</span>
          <span>Uploaded files: {existingDraft ? existingDraftAssetCount : assetPaths.split(",").filter(Boolean).length}</span>
          <span>Payment model: {paymentNames[displayMethod] || displayMethod}</span>
          <span>Rate / fee: ₦{displayRate.toLocaleString("en-NG")}</span>
          <span>Maximum campaign budget: ₦{displayBudget.toLocaleString("en-NG")}</span>
          <span>Target results: {displayResults.toLocaleString("en-NG")}</span>
          {displayDestination && <span>Destination: {displayDestination}</span>}
        </div>
        {fundingQuote && <div className="infoBox"><h3>Funding breakdown</h3><p>Paystack charges the gross amount shown. AdBridge snapshots the commission rate for this checkout.</p><div className="summary"><span>Gross campaign funding: ₦{fundingQuote.gross_amount.toLocaleString("en-NG")}</span><span>Platform commission ({fundingQuote.platform_commission_rate}%): ₦{fundingQuote.platform_fee_amount.toLocaleString("en-NG")}</span><span><b>Net delivery budget: ₦{fundingQuote.net_delivery_budget.toLocaleString("en-NG")}</b></span></div><p>Creator payments and campaign delivery are capped at the net delivery budget, not the gross payment.</p></div>}
        <div className="infoBox"><b>Real payment only</b><p>Entering a budget never counts as funding. A campaign is marked funded only after AdBridge confirms the selected payment source and records the exact funding transaction.</p></div>
        {error && <div className="errorBox" role="alert">{error}</div>}
        {!saved && existingDraftMode ? <div className={error ? "errorBox" : "successBox"} role="status">{error || (existingDraftLoading ? "Loading your saved campaign draft…" : "This draft could not be resumed. Return to campaign management and try again.")}{!existingDraftLoading&&<p><Link className="secondary" href={"/advertiser/campaigns/"+campaignIdFromUrl+"/edit"}>Open draft editor →</Link></p>}</div> : !saved ? <button className="primary fullButton" disabled={saving} onClick={createCampaign}>{saving ? "Saving campaign draft…" : "Save campaign draft →"}</button> : <>
          <div className="successBox"><b>Draft saved.</b><br />Your campaign has been created but is not funded or live yet.</div>
          {walletFunded ? <div className="successBox"><b>Campaign funded from your advertiser wallet.</b><p>Wallet debit: ₦{fundingQuote?.gross_amount.toLocaleString("en-NG")||"—"}. Your campaign is now awaiting AdBridge review and activation.</p><Link className="primary fullButton" href={"/advertiser/results?campaign="+encodeURIComponent(campaignId)}>View campaign →</Link></div> : <>
            <button className="primary fullButton" disabled={paying||walletPaying} onClick={pay}>{paying ? "Calculating funding terms…" : fundingQuote ? "Confirm and pay ₦" + fundingQuote.gross_amount.toLocaleString("en-NG") + " with Paystack →" : "Review funding breakdown →"}</button>
            <div className="infoBox"><b>Pay from advertiser wallet</b><p>Available wallet balance: {walletLoading?"Loading…":walletBalance===null?"Unavailable":"₦"+walletBalance.toLocaleString("en-NG")}</p><p>Use credits from campaign surplus and refunds to fund this campaign.</p><button type="button" className="secondary fullButton" disabled={walletLoading||walletBalance===null||walletPaying||paying||(fundingQuote!==null&&walletBalance<fundingQuote.gross_amount)} onClick={payWithWallet}>{walletPaying?"Processing wallet payment…":fundingQuote?"Pay ₦"+fundingQuote.gross_amount.toLocaleString("en-NG")+" from wallet →":"Review wallet payment →"}</button>{fundingQuote&&walletBalance!==null&&walletBalance<fundingQuote.gross_amount&&<p>Your wallet needs another ₦{(fundingQuote.gross_amount-walletBalance).toLocaleString("en-NG")} to fund this campaign.</p>}</div>
            <Link className="secondary fullButton" href="/advertiser">Keep as draft</Link>
          </>}
        </>}
      </div>
    </main>
  );
}
