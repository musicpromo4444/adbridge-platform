"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { normalizeManualMetricInput } from "@/lib/manual-metric-review.mjs";
import { submitManualMetricEvidence } from "@/lib/manual-metric-review-client";
import { CreatorMetricReviewHistory } from "./metric-review-history";
import { normalizeSocialPostUrl } from "@/lib/social-post-url.mjs";



const platforms = ["TikTok", "Instagram Reels", "Instagram", "YouTube", "YouTube Shorts", "Facebook", "Facebook Reels", "X", "Snapchat"];

function canonicalTrackingPlatform(value: string) {
  const normalized = value.trim().toLowerCase();
  if (normalized.startsWith("instagram")) return "instagram";
  if (normalized.startsWith("youtube")) return "youtube";
  if (normalized.startsWith("facebook")) return "facebook";
  if (normalized === "twitter") return "x";
  return normalized;
}

const first = <T,>(value: T | T[] | null | undefined): T | null =>
  Array.isArray(value) ? value[0] ?? null : value ?? null;

export default function Submit() {
  const params = useSearchParams();
  const job = params.get("job") || "";
  const retrySubmissionId = params.get("submission") || "";
  const retryMode = params.get("metric") === "retry" && !!retrySubmissionId;
  const [posted, setPosted] = useState("");
  const [evidence, setEvidence] = useState("");
  const [note, setNote] = useState("");
  const [platform, setPlatform] = useState("TikTok");
  const [availablePlatforms, setAvailablePlatforms] = useState<string[]>([]);
  const [platformsLoading, setPlatformsLoading] = useState(true);
  const [sent, setSent] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [method, setMethod] = useState("");
  const [trackingUrl, setTrackingUrl] = useState("");
  const [claimedMetric, setClaimedMetric] = useState("");
  const [metricEvidenceUrl, setMetricEvidenceUrl] = useState("");
  const [savedSubmissionId, setSavedSubmissionId] = useState("");
  const [manualMetricSaved, setManualMetricSaved] = useState(false);
  const [manualMetricError, setManualMetricError] = useState("");
  const [retryBlockedMessage, setRetryBlockedMessage] = useState("");
  const [latestReviewNote, setLatestReviewNote] = useState("");

  useEffect(() => {
    let active = true;
    async function loadPaymentMethod() {
      if (!supabase) { setError("AdBridge database connection is not available."); setPlatformsLoading(false); return; }
      const { data: { user }, error: authError } = await supabase.auth.getUser();
      if (authError || !user) {
        window.location.href = "/login";
        return;
      }
      const { data: profile, error: profileError } = await supabase
        .from("profiles").select("role,verified").eq("id", user.id).maybeSingle();
      if (profileError) { setError("We couldn't verify your Creator account. Refresh and try again."); return; }
      if (profile?.role !== "creator") { window.location.href = profile?.role === "advertiser" ? "/advertiser" : "/"; return; }
      if (!profile.verified) { window.location.href = "/creator/verification"; return; }

      if (retryMode) {
        const { data: submission, error: submissionError } = await supabase
          .from("submissions")
          .select("id,status,tracking_platform,campaigns(payment_method)")
          .eq("id", retrySubmissionId)
          .eq("creator_id", user.id)
          .maybeSingle();
        if (!active) return;
        if (submissionError || !submission) {
          setRetryBlockedMessage("This campaign submission could not be found for your account.");
          setPlatformsLoading(false);
          return;
        }
        setSavedSubmissionId(submission.id);
        const savedPlatform = platforms.find(value => canonicalTrackingPlatform(value) === submission.tracking_platform);
        if (savedPlatform) setPlatform(savedPlatform);
        setAvailablePlatforms(savedPlatform ? [savedPlatform] : []);
        setPlatformsLoading(false);
        const campaign = first(submission.campaigns);
        const paymentMethod = String(campaign?.payment_method || "");
        setMethod(paymentMethod);
        if (!["cpm", "views"].includes(paymentMethod.toLowerCase())) {
          setRetryBlockedMessage("Manual view evidence is only available for CPM campaigns.");
          return;
        }
        if (submission.status !== "waiting") {
          setRetryBlockedMessage("This submission is no longer awaiting metric review.");
          return;
        }

        const { data: latest, error: metricError } = await supabase
          .from("metric_verifications")
          .select("id,status,review_note,created_at")
          .eq("submission_id", submission.id)
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle();
        if (!active) return;
        if (metricError) {
          setRetryBlockedMessage("The current evidence status could not be checked. Refresh before submitting again.");
          return;
        }
        if (latest?.status === "pending") {
          setLatestReviewNote(latest.review_note || "");
          setRetryBlockedMessage("Your latest manual evidence is still awaiting review. Do not submit another copy yet.");
          return;
        }
        setLatestReviewNote(latest?.review_note || "");
        setRetryBlockedMessage("");
        return;
      }

      if (!job) { setError("Open this page from an accepted campaign."); setPlatformsLoading(false); return; }
      const { data: creatorJob } = await supabase
        .from("creator_campaigns")
        .select("campaign_id,status")
        .eq("id", job)
        .eq("creator_id", user.id)
        .maybeSingle();
      if (!creatorJob) { setError("Accepted campaign job could not be found for your account."); setPlatformsLoading(false); return; }
      if (!["accepted","in_progress","changes_requested"].includes(creatorJob.status)) { setError("This campaign job is not eligible for a new submission."); setPlatformsLoading(false); return; }
      const [campaignResult, targetResult] = await Promise.all([
        supabase.from("campaigns").select("payment_method,status").eq("id", creatorJob.campaign_id).maybeSingle(),
        supabase.from("campaign_platforms").select("platform").eq("campaign_id", creatorJob.campaign_id).eq("enabled", true)
      ]);
      if (!active) return;
      if (campaignResult.error || targetResult.error || !campaignResult.data) {
        setError("Campaign platform requirements could not be loaded. Refresh and try again.");
        setPlatformsLoading(false);
        return;
      }
      if (campaignResult.data.status !== "active") { setError("This campaign is not accepting submissions yet."); setPlatformsLoading(false); return; }
      const targetIds = (targetResult.data || []).map(row => row.platform);
      const allowed = targetIds.includes("all")
        ? platforms
        : platforms.filter(value => targetIds.includes(canonicalTrackingPlatform(value)));
      setAvailablePlatforms(allowed);
      if (allowed.length) setPlatform(current => allowed.includes(current) ? current : allowed[0]);
      else setError("This campaign does not have a supported social platform for post submission.");
      setMethod(String(campaignResult.data.payment_method || ""));
      setPlatformsLoading(false);
    }
    void loadPaymentMethod();
    return () => { active = false; };
  }, [job, retryMode, retrySubmissionId]);

  const isCpm = ["cpm", "views"].includes(method.toLowerCase());
  const special = ["product_placement", "brand_mention", "partnership", "job", "placement"].includes(method.toLowerCase());

  async function saveManualEvidence(submissionId: string) {
    if (!supabase) throw new Error("Database connection is not ready.");
    const normalized = normalizeManualMetricInput(claimedMetric, metricEvidenceUrl);
    await submitManualMetricEvidence(supabase, {
      submissionId,
      claimedMetric: normalized.claimedMetric,
      evidenceUrl: normalized.evidenceUrl,
      note: note.trim() || null,
    });
    setManualMetricSaved(true);
    setManualMetricError("");
  }

  async function retryManualEvidence() {
    if (!savedSubmissionId || saving) return;
    setSaving(true);
    setManualMetricError("");
    try {
      await saveManualEvidence(savedSubmissionId);
    } catch (retryError) {
      setManualMetricError(retryError instanceof Error ? retryError.message : "Manual evidence could not be saved. Try again.");
    } finally {
      setSaving(false);
    }
  }

  async function submit() {
    if (retryMode) {
      if (!supabase || !savedSubmissionId) {
        setError("The existing submission could not be loaded.");
        return;
      }
      if (retryBlockedMessage) {
        setError(retryBlockedMessage);
        return;
      }
      setSaving(true);
      setError("");
      setManualMetricError("");
      try {
        await saveManualEvidence(savedSubmissionId);
        setSent(true);
      } catch (retryError) {
        setManualMetricError(retryError instanceof Error ? retryError.message : "Updated metric evidence could not be saved. Try again.");
      } finally {
        setSaving(false);
      }
      return;
    }

    if (!supabase || !job) {
      setError("Open this page from an accepted campaign.");
      return;
    }
    let normalizedPostUrl: string;
    try {
      normalizedPostUrl = normalizeSocialPostUrl(platform, posted);
    } catch (urlError) {
      setError(urlError instanceof Error ? urlError.message : "Enter a valid public post URL for the selected platform.");
      return;
    }

    setSaving(true);
    setError("");
    setManualMetricError("");
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      setError("Please sign in again.");
      setSaving(false);
      return;
    }

    const { data: creatorJob, error: jobError } = await supabase
      .from("creator_campaigns")
      .select("id,campaign_id,creator_id,status")
      .eq("id", job)
      .eq("creator_id", user.id)
      .single();
    if (jobError || !creatorJob) {
      setError("Campaign job not found.");
      setSaving(false);
      return;
    }
    if (["submitted", "approved", "completed"].includes(creatorJob.status)) {
      setError("This campaign has already been submitted.");
      setSaving(false);
      return;
    }

    const { data: campaign, error: campaignError } = await supabase
      .from("campaigns")
      .select("payment_method,desired_results,platform,status")
      .eq("id", creatorJob.campaign_id)
      .single();
    if (campaignError || !campaign) {
      setError("Campaign details could not be loaded.");
      setSaving(false);
      return;
    }
    if (String(campaign.status) !== "active") {
      setError("This campaign is not accepting submissions yet.");
      setSaving(false);
      return;
    }

    const paymentMethod = String(campaign.payment_method || "");
    const cpmCampaign = ["cpm", "views"].includes(paymentMethod.toLowerCase());
    let manualMetricInput: { claimedMetric: number; evidenceUrl: string } | null = null;
    if (cpmCampaign && (claimedMetric.trim() || metricEvidenceUrl.trim())) {
      try {
        manualMetricInput = normalizeManualMetricInput(claimedMetric, metricEvidenceUrl);
      } catch (inputError) {
        setError(inputError instanceof Error ? inputError.message : "Check the manual metric evidence.");
        setSaving(false);
        return;
      }
    }
    setMethod(paymentMethod);

    const targetMetric = cpmCampaign ? Number(campaign.desired_results || 0) : null;
    const isSpecial = ["product_placement", "brand_mention", "partnership", "job", "placement"].includes(paymentMethod.toLowerCase());
    const finalNote = isSpecial
      ? [note.trim(), evidence.trim() ? "Proof/evidence: " + evidence.trim() : ""].filter(Boolean).join("\n")
      : note.trim();

    const { data: result, error: rpcError } = await supabase.rpc("submit_creator_campaign_work", {
      p_job_id: job,
      p_posted_url: normalizedPostUrl,
      p_tracking_platform: canonicalTrackingPlatform(platform),
      p_note: note.trim() || null,
      p_evidence: evidence.trim() || null,
    });
    if (rpcError || !result?.submission_id) {
      setError(rpcError?.message || "Submission failed. Nothing was submitted.");
      setSaving(false);
      return;
    }

    const submissionId = String(result.submission_id);
    setSavedSubmissionId(submissionId);
    if (result.tracking_slug) {
      setTrackingUrl(window.location.origin + "/go/" + result.tracking_slug);
    }

    if (manualMetricInput) {
      try {
        await submitManualMetricEvidence(supabase, {
          submissionId,
          claimedMetric: manualMetricInput.claimedMetric,
          evidenceUrl: manualMetricInput.evidenceUrl,
          note: note.trim() || null,
        });
        setManualMetricSaved(true);
      } catch (metricError) {
        setManualMetricError(metricError instanceof Error
          ? metricError.message
          : "Your work was submitted, but manual metric evidence could not be saved. Retry before leaving this page.");
      }
    }

    setSent(true);
    setSaving(false);
  }

  return (
    <main className="formPage">
      <Link href="/creator/work" className="back">← My Work</Link>
      <div className="formCard">
        {retryMode ? (
          <>
            <span className="eyebrow">UPDATE CPM METRIC EVIDENCE</span>
            <h1>Submit corrected <em>evidence.</em></h1>
            <p>This updates the existing campaign submission. It does not create another creator job or new campaign submission.</p>
            {retryBlockedMessage && <div className="successBox" role="alert">{retryBlockedMessage}</div>}
            {latestReviewNote && <div className="infoBox"><b>Latest review feedback</b><p>{latestReviewNote}</p></div>}
            <label>Current whole-number view count</label>
            <input className="textInput" value={claimedMetric} onChange={event => setClaimedMetric(event.target.value)} inputMode="numeric" placeholder="e.g. 12500" disabled={saving || sent || !!retryBlockedMessage} />
            <label>Public insights / evidence URL</label>
            <input className="textInput" value={metricEvidenceUrl} onChange={event => setMetricEvidenceUrl(event.target.value)} placeholder="https://..." disabled={saving || sent || !!retryBlockedMessage} />
            <label>Note for AdBridge review</label>
            <textarea value={note} onChange={event => setNote(event.target.value)} placeholder="Explain what changed or where the evidence can be checked…" disabled={saving || sent || !!retryBlockedMessage} />
            {error && <div className="successBox" role="alert">{error}</div>}
            {manualMetricError && <div className="successBox" role="alert">{manualMetricError}</div>}
            <button className="primary" type="button" disabled={saving || sent || !!retryBlockedMessage} onClick={() => void submit()}>
              {saving ? "Sending…" : sent ? "Updated evidence submitted ✓" : "Submit updated evidence →"}
            </button>
            {sent && <div className="successBox">Updated manual metric evidence was sent for review. Any eligible payment remains subject to verified target and funded-budget checks.</div>}
            <CreatorMetricReviewHistory submissionId={retrySubmissionId} />
          </>
        ) : (
          <>
            <span className="eyebrow">SEND COMPLETED WORK</span>
            <h1>Ready to <em>submit?</em></h1>
            <p>Submit the public link. AdBridge verifies results where the configured platform integration supports it.</p>

            <label>Platform</label>
            <select className="textInput" value={platform} onChange={event => setPlatform(event.target.value)} disabled={sent}>
              {availablePlatforms.map(value => <option key={value}>{value}</option>)}
            </select>

            <label>Published work link</label>
            <input className="textInput" value={posted} onChange={event => setPosted(event.target.value)} placeholder="https://tiktok.com/..." disabled={sent} />

            {platform === "Snapchat" && (
              <>
                <label>Evidence / Insights link</label>
                <input className="textInput" value={evidence} onChange={event => setEvidence(event.target.value)} placeholder="Paste eligible Insights evidence link" disabled={sent} />
              </>
            )}

            {special && (
              <>
                <label>Proof / evidence</label>
                <input className="textInput" value={evidence} onChange={event => setEvidence(event.target.value)} placeholder="Optional screenshot, transcript or proof link" disabled={sent} />
              </>
            )}

            {isCpm && (
              <div className="infoBox">
                <b>Optional manual view evidence</b>
                <p>If AdBridge cannot retrieve views automatically for this platform, you may submit the current whole-number view count and a public insights/evidence URL. AdBridge reviews this separately; an accepted metric does not guarantee a payout.</p>
                <label>Current view count</label>
                <input className="textInput" value={claimedMetric} onChange={event => setClaimedMetric(event.target.value)} inputMode="numeric" placeholder="e.g. 12500" disabled={sent} />
                <label>Public insights / evidence URL</label>
                <input className="textInput" value={metricEvidenceUrl} onChange={event => setMetricEvidenceUrl(event.target.value)} placeholder="https://..." disabled={sent} />
              </div>
            )}

            <label>{special ? "Add a note for AdBridge review" : "Anything AdBridge should know?"}</label>
            <textarea value={note} onChange={event => setNote(event.target.value)} placeholder="Optional note" disabled={sent} />

            {error && <div className="successBox" role="alert">{error}</div>}
            {manualMetricError && <div className="successBox" role="alert">{manualMetricError}</div>}

            <button className="primary" disabled={saving || sent || platformsLoading || !availablePlatforms.length} onClick={() => void submit()}>
              {saving ? "Sending…" : sent ? "Sent for approval ✓" : "Send for approval →"}
            </button>

            {sent && (
              <>
                <div className="successBox">
                  <b>Submission received.</b>
                  <br />
                  {trackingUrl && <>Your unique campaign link: <a href={trackingUrl} target="_blank" rel="noreferrer noopener">{trackingUrl}</a><br />Use this link wherever you promote the campaign.<br /></>}
                  {manualMetricSaved
                    ? "Manual view evidence was sent for AdBridge review. Any eligible CPM payment will appear separately in your earnings ledger."
                    : manualMetricError
                      ? "Your campaign work was submitted, but manual metric evidence still needs to be saved."
                      : cpmCampaignText(method)}
                </div>
                {manualMetricError && savedSubmissionId && (
                  <button className="secondary" type="button" disabled={saving} onClick={() => void retryManualEvidence()}>
                    {saving ? "Retrying…" : "Retry manual evidence"}
                  </button>
                )}
                <Link className="secondary" href="/creator/work">Back to my work →</Link>
                {(manualMetricSaved || manualMetricError) && savedSubmissionId && (
                  <CreatorMetricReviewHistory submissionId={savedSubmissionId} />
                )}
              </>
            )}
          </>
        )}
      </div>
    </main>
  );
}

function cpmCampaignText(paymentMethod: string) {
  return ["cpm", "views"].includes(paymentMethod.toLowerCase())
    ? "AdBridge will check supported platform metrics. Manual evidence can be submitted when automatic metrics are unavailable."
    : "AdBridge will verify tracked results according to the campaign model.";
}
