"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabase";
import { completionReasonLabel } from "@/lib/campaign-lifecycle";
import { countryNameForCode } from "@/lib/countries";

type Campaign = {
  id: string;
  name: string;
  goal: string;
  target_country: string | null;
  platform: string | null;
  status: string;
  max_budget: number | null;
  desired_results: number | null;
  payment_method: string | null;
  payment_rate: number | null;
  funded_amount: number | null;
  platform_commission_rate: number | null;
  platform_fee_amount: number | null;
  net_delivery_budget: number | null;
  admin_review_status: string;
  review_reason: string | null;
  correction_required: string | null;
  approved_at: string | null;
  scheduled_launch_at: string | null;
  completion_reason: string | null;
  completed_at: string | null;
  created_at: string;
};

const money = (value: number | null) => "₦" + Number(value || 0).toLocaleString("en-NG", { maximumFractionDigits: 2 });
const pretty = (value: string | null | undefined) => (value || "Not specified").replaceAll("_", " ");
const statuses = [
  ["all", "All campaigns"],
  ["draft", "Draft"],
  ["funded", "Funded"],
  ["active", "Active"],
  ["paused", "Paused"],
  ["completed", "Completed"],
  ["closed", "Closed"],
  ["cancelled", "Cancelled"]
];

export default function Campaigns() {
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [tab, setTab] = useState("all");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState("");
  const [stopQuote, setStopQuote] = useState<{
    campaignId: string; campaignName: string; action: "paused" | "closed";
    funded_amount: number; committed_or_spent: number; previous_refunds: number;
    unspent_balance: number; delivered_results: number; target_results: number; delivery_percent: number;
    fee_percent: number; retention_percent: number; retention_amount: number; creator_payments_counted: number;
    platform_fee_amount: number; commission_refund_amount: number; fee_amount: number; refund_amount: number;
    pause_explanation?: string; refund_explanation?: string;
  } | null>(null);

  const load = useCallback(async (initial = false) => {
    if (!supabase) {
      setError("AdBridge database is not connected yet.");
      setLoading(false);
      setRefreshing(false);
      return;
    }
    if (initial) setLoading(true);
    else setRefreshing(true);
    setError("");
    try {
      const { data: { user }, error: authError } = await supabase.auth.getUser();
      if (authError || !user) {
        window.location.href = "/login";
        return;
      }
      const { data, error: queryError } = await supabase
        .from("campaigns")
         .select("id,name,goal,target_country,platform,status,max_budget,desired_results,payment_method,payment_rate,funded_amount,platform_commission_rate,platform_fee_amount,net_delivery_budget,admin_review_status,review_reason,correction_required,approved_at,scheduled_launch_at,completion_reason,completed_at,created_at")
        .eq("advertiser_id", user.id)
        .order("created_at", { ascending: false });
      if (queryError) {
        setError("We couldn't load your campaigns right now. Please refresh and try again.");
      } else {
        setCampaigns((data || []) as Campaign[]);
      }
    } catch {
      setError("AdBridge could not be reached. Check your connection and refresh your campaigns.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => { void load(true); }, [load]);

  // Live updates for advertiser campaign lifecycle changes.
  useEffect(() => {
    let channel: ReturnType<NonNullable<typeof supabase>["channel"]> | null = null;
    let disposed = false;
    async function connect() {
      if (!supabase) return;
      const { data: { user } } = await supabase.auth.getUser();
      if (!user || disposed) return;
      channel = supabase.channel(`advertiser-campaigns-${user.id}`)
        .on("postgres_changes", { event: "*", schema: "public", table: "campaigns", filter: `advertiser_id=eq.${user.id}` }, () => { void load(false); })
        .on("postgres_changes", { event: "*", schema: "public", table: "campaign_payments" }, () => { void load(false); })
        .subscribe();
    }
    void connect();
    return () => { disposed = true; if (channel && supabase) void supabase.removeChannel(channel); };
  }, [load]);

  const counts = useMemo(() => ({
    all: campaigns.length,
    draft: campaigns.filter(c => c.status === "draft").length,
    funded: campaigns.filter(c => c.status === "funded").length,
    active: campaigns.filter(c => c.status === "active").length,
    paused: campaigns.filter(c => c.status === "paused").length,
    completed: campaigns.filter(c => c.status === "completed").length,
    closed: campaigns.filter(c => c.status === "closed").length,
    cancelled: campaigns.filter(c => c.status === "cancelled").length
  }), [campaigns]);

  const filtered = useMemo(() => campaigns.filter(c =>
    (tab === "all" || c.status === tab) &&
    [c.name, c.goal, c.target_country || "", c.platform || "", c.payment_method || "", c.status]
      .join(" ").toLowerCase().includes(search.toLowerCase().trim())
  ), [campaigns, tab, search]);

  async function openStopConfirmation(c: Campaign, action: "paused" | "closed") {
    if (!supabase) return;
    setBusy(c.id);
    setError("");
    setMessage("");
    try {
      const { data, error: quoteError } = await supabase.rpc("get_campaign_stop_quote", {
        p_campaign_id: c.id, p_action: action
      });
      if (quoteError || !data?.ok) {
        setError(quoteError?.message || "We couldn't calculate the campaign balance. Nothing has been changed.");
      } else {
        setStopQuote({ campaignId: c.id, campaignName: c.name, action, ...data });
      }
    } catch {
      setError("We couldn't reach AdBridge to calculate the campaign balance. Nothing has been changed. Please try again.");
    } finally {
      setBusy("");
    }
  }

  async function confirmStop() {
    if (!supabase || !stopQuote) return;
    const id = stopQuote.campaignId;
    setBusy(id);
    setError("");
    try {
      const { data, error: stopError } = await supabase.rpc("confirm_campaign_stop", {
        p_campaign_id: id, p_action: stopQuote.action
      });
      if (stopError || !data?.ok) {
        setError(stopError?.message || "We couldn't complete that action. Your campaign was not changed.");
        return;
      }

      if (data.status === "paused") {
        setMessage("Campaign paused. Its remaining funds stay reserved.");
      } else {
        const expectedRefund = Number(data.refund_amount || 0);
        let closeMessage = expectedRefund > 0
          ? "Campaign closed. Your refund request has been recorded and is awaiting payment processing."
          : "Campaign closed. There is no eligible unspent balance to refund.";

        if (expectedRefund > 0) {
          try {
            const { data: refundId, error: refundLookupError } = await supabase.rpc(
              "get_my_campaign_pending_refund",
              { p_campaign_id: id }
            );
            if (refundLookupError || !refundId) {
              closeMessage = "Campaign closed. Your refund request is recorded, but automatic processing could not be started. AdBridge administrators can review and settle it.";
            } else {
              const { data: refundResult, error: refundProcessError } = await supabase.functions.invoke(
                "process-campaign-refund",
                { body: { refund_payment_id: refundId } }
              );
              const refundStates = (refundResult?.attempts || []).map(
                (attempt: { status?: string }) => attempt.status || "unknown"
              );
              closeMessage = refundProcessError || !refundResult?.ok
                ? "Campaign closed. Your refund request is saved; automatic Paystack processing could not start, so it remains available for admin settlement."
                : refundStates.length === 0
                  ? "Campaign closed. The refund request is saved, but no Paystack refund allocation was created. AdBridge administrators can review the payment method and settle it."
                  : refundStates.every((status: string) => status === "processed")
                    ? "Campaign closed. Paystack confirms the refund is processed. Your bank may take additional time to credit the funds."
                    : refundStates.some((status: string) => ["failed", "manual_review", "needs-attention"].includes(status))
                      ? "Campaign closed. Paystack needs attention on this refund. The request is saved and AdBridge administrators can review the affected allocation."
                      : "Campaign closed. Your Paystack refund has been submitted and is awaiting provider processing.";
            }
          } catch {
            closeMessage = "Campaign closed. Your refund request is recorded, but automatic Paystack processing could not be confirmed. AdBridge administrators can review the settlement.";
          }
        }
        setMessage(closeMessage);
      }

      setStopQuote(null);
      try {
        await load();
      } catch {
        setError("Your campaign action was saved, but the campaign list could not refresh. Please refresh the page.");
      }
    } catch {
      setError("We couldn't reach AdBridge to complete that action. Refresh the campaign list before trying again.");
    } finally {
      setBusy("");
    }
  }

  async function changeStatus(id: string, status: string) {
    if (!supabase) return;
    setBusy(id);
    setError("");
    setMessage("");
    try {
      const { error: rpcError } = await supabase.rpc("set_campaign_status", {
        p_campaign_id: id, p_status: status
      });
      if (rpcError) {
        setError(rpcError.message || "We couldn't update this campaign. Please try again.");
      } else {
        setMessage(status === "active" ? "Campaign activated or resumed successfully." : `Campaign status updated to ${status.replaceAll("_", " ")}.`);
        await load();
      }
    } catch {
      setError("We couldn't reach AdBridge to update this campaign. Refresh the page before trying again.");
    } finally {
      setBusy("");
    }
  }

  return (
    <main className="formPage">
      <Link href="/advertiser" className="back">← Advertiser Dashboard</Link>
      <div className="formCard wide">
        <span className="eyebrow">YOUR CAMPAIGNS</span>
        <h1>Everything you're <em>running.</em></h1>
        <p>Manage campaign drafts, activate fully funded campaigns, pause delivery, close campaigns and review performance.</p>
        <div className="choiceRow">
          <Link className="primary" href="/advertiser/new">＋ Start a new campaign</Link>
          <button className="secondary" type="button" onClick={() => void load()} disabled={loading || refreshing || !!busy}>
            {refreshing ? "Refreshing…" : "Refresh campaigns"}
          </button>
        </div>

        <div className="statsGrid" aria-label="Campaign status totals">
          <div><b>ALL CAMPAIGNS</b><strong>{loading ? "—" : counts.all}</strong></div>
          <div><b>DRAFTS</b><strong>{loading ? "—" : counts.draft}</strong></div>
          <div><b>FUNDED</b><strong>{loading ? "—" : counts.funded}</strong></div>
          <div><b>ACTIVE</b><strong>{loading ? "—" : counts.active}</strong></div>
          <div><b>PAUSED</b><strong>{loading ? "—" : counts.paused}</strong></div>
          <div><b>COMPLETED</b><strong>{loading ? "—" : counts.completed}</strong></div>
        </div>

        <div className="filterRow">
          <input className="textInput" value={search} onChange={e => setSearch(e.target.value)} placeholder="Search by campaign, goal, platform or status…" aria-label="Search campaigns" />
          <select className="textInput" value={tab} onChange={e => setTab(e.target.value)} aria-label="Filter campaigns by status">
            {statuses.map(([value, label]) => <option key={value} value={value}>{label} ({counts[value as keyof typeof counts]})</option>)}
          </select>
        </div>

        {loading && <div className="successBox">Loading campaigns…</div>}
        {!loading && error && <div className="errorBox" role="alert">{error}</div>}
        {!loading && !error && message && <div className="successBox" role="status">✓ {message}</div>}

        {!loading && !error && filtered.length > 0 && (
          <div className="opps">
            {filtered.map(c => {
              const isTerminal = ["closed", "cancelled", "completed"].includes(c.status);
              const canActivate = (c.status === "funded" || c.status === "paused") && Number(c.net_delivery_budget || 0) > 0 && c.admin_review_status === "approved" && !!c.scheduled_launch_at && new Date(c.scheduled_launch_at).getTime() <= Date.now();
              return (
                <article key={c.id}>
                  <div className="choiceRow">
                    <b>{pretty(c.status).toUpperCase()}</b>
                    <small>{new Date(c.created_at).toLocaleDateString()}</small>
                  </div>
                  <h3>{c.name}</h3>
                  {c.status === "completed" && <div className="infoBox"><b>Campaign delivery completed</b><p>{completionReasonLabel(c.completion_reason)}</p>{c.completed_at && <small>{new Date(c.completed_at).toLocaleString()}</small>}</div>}
                  <p>{pretty(c.goal)} · {c.platform || "Multiple platforms"} · Target country: {countryNameForCode(c.target_country)} · {Number(c.desired_results || 0).toLocaleString("en-NG")} target results</p>
                  <p>{pretty(c.payment_method)} · {money(c.payment_rate)} per result</p>
                  <div className="statsGrid">
                    <div><b>GROSS BUDGET</b><strong>{money(c.max_budget)}</strong></div>
                    <div><b>PLATFORM COMMISSION ({Number(c.platform_commission_rate || 0)}%)</b><strong>{money(c.platform_fee_amount)}</strong></div>
                    <div><b>NET DELIVERY BUDGET</b><strong>{money(c.net_delivery_budget)}</strong></div>
                    <div><b>CONFIRMED GROSS FUNDING</b><strong>{money(c.funded_amount)}</strong></div>
                    <div><b>ADMIN REVIEW</b><strong>{c.admin_review_status||"pending"}</strong></div>
                    {c.scheduled_launch_at&&<div><b>SCHEDULED LAUNCH</b><strong>{new Date(c.scheduled_launch_at).toLocaleString()}</strong></div>}
                    <div><b>TARGET RESULTS</b><strong>{Number(c.desired_results || 0).toLocaleString("en-NG")}</strong></div>
                  </div>
                  <div className="choiceRow">
                    <Link className="secondary" href={"/advertiser/results?campaign=" + c.id}>Results</Link>
                    <Link className="secondary" href={"/advertiser/review?campaign=" + c.id}>Review work</Link>{["cpa","cost_per_action"].includes((c.payment_method||"").toLowerCase()) && <Link className="secondary" href={"/advertiser/campaigns/" + c.id + "/postback"}>CPA postback settings</Link>}
                    <Link className="secondary" href="/advertiser/budget">Budget control</Link>
                    {c.status === "draft" && Number(c.funded_amount || 0) === 0 && <Link className="secondary" href={"/advertiser/campaigns/" + c.id + "/edit"}>Edit draft</Link>}
                    {c.status === "active" && <button className="secondary" disabled={busy === c.id} onClick={() => void openStopConfirmation(c, "paused")}>{busy === c.id ? "Calculating…" : "Pause campaign"}</button>}
                    {canActivate && <button className="primary" disabled={busy === c.id} onClick={() => void changeStatus(c.id, "active")}>{busy === c.id ? "Saving…" : c.status === "funded" ? "Activate campaign" : "Resume campaign"}</button>}
                    {!isTerminal && <button className="secondary" disabled={busy === c.id} onClick={() => void openStopConfirmation(c, "closed")}>{busy === c.id ? "Calculating…" : "Close campaign"}</button>}
                  </div>
                  {c.status === "funded" && c.admin_review_status === "pending" && <small>Funding is confirmed. AdBridge admin must review the media and destination before launch.</small>}
                  {c.admin_review_status === "approved" && c.scheduled_launch_at && <div className="infoBox"><b>Approved · scheduled launch</b><p>{new Date(c.scheduled_launch_at).toLocaleString()}</p><small>The campaign starts after the 24-hour notice period. You can activate it after the scheduled time if the scheduler has not already done so.</small></div>}
                  {c.admin_review_status === "rejected" && <div className="infoBox"><b>Campaign rejected</b><p><b>Reason:</b> {c.review_reason||"No reason recorded"}</p><p><b>Correction required:</b> {c.correction_required||"No correction recorded"}</p>{c.status==="closed"&&<small>A full refund including platform commission was requested for the funded campaign.</small>}</div>}
                  {(c.status === "funded" || c.status === "paused") && Number(c.net_delivery_budget || 0) <= 0 && <div className="infoBox">This campaign has no net delivery budget and cannot be activated. Contact AdBridge support for funding review.</div>}
                  {isTerminal && <small>This campaign is in a terminal state. Create a new campaign to launch different work.</small>}
                </article>
              );
            })}
          </div>
        )}

        {!loading && !error && filtered.length === 0 && (
          <div className="notificationEmpty">
            <h2>{campaigns.length ? "No campaigns match this filter" : "No campaigns yet"}</h2>
            <p>{campaigns.length ? "Try another status or search term." : "Create your first campaign to start working with AdBridge creators and publishers."}</p>
            {!campaigns.length && <Link href="/advertiser/new">Create a campaign →</Link>}
          </div>
        )}
      </div>
      {stopQuote && (
        <div role="presentation" onMouseDown={e => { if (e.target === e.currentTarget && !busy) setStopQuote(null); }}
          style={{ position: "fixed", inset: 0, zIndex: 1000, background: "rgba(12,18,32,.62)", display: "grid", placeItems: "center", padding: 18 }}>
          <section role="dialog" aria-modal="true" aria-labelledby="stop-title"
            style={{ width: "min(100%, 540px)", maxHeight: "90vh", overflowY: "auto", background: "#fff", color: "#172033", borderRadius: 18, padding: 24, boxShadow: "0 24px 80px rgba(0,0,0,.25)" }}>
            <span className="eyebrow">PLEASE REVIEW BEFORE CONFIRMING</span>
            <h2 id="stop-title">{stopQuote.action === "paused" ? "Pause this campaign?" : "Close this campaign?"}</h2>
            <p><b>{stopQuote.campaignName}</b></p>
            {stopQuote.action === "paused" ? (
              <>
                <p>{stopQuote.pause_explanation}</p>
                <div className="statsGrid">
                  <div><b>FUNDS COMMITTED / SPENT</b><strong>{money(stopQuote.committed_or_spent)}</strong></div>
                  <div><b>UNSPENT BALANCE</b><strong>{money(stopQuote.unspent_balance)}</strong></div>
                  <div><b>PAUSE FEE</b><strong>{stopQuote.fee_percent}% · {money(stopQuote.fee_amount)}</strong></div>
                  <div><b>REFUND NOW</b><strong>{money(0)}</strong></div>
                </div>
                <p><b>Important:</b> Pausing is temporary. Your unspent funds remain reserved in this campaign. No refund is sent, and you can resume delivery later.</p>
              </>
            ) : (
              <>
                <p>{stopQuote.refund_explanation}</p>
                <div className="statsGrid">
                  <div><b>ORIGINAL CONFIRMED FUNDING</b><strong>{money(stopQuote.funded_amount)}</strong></div>
                  <div><b>COMMITTED / SPENT</b><strong>{money(stopQuote.committed_or_spent)}</strong></div>
                  <div><b>PREVIOUS REFUNDS</b><strong>{money(stopQuote.previous_refunds)}</strong></div>
                  <div><b>VERIFIED DELIVERY</b><strong>{stopQuote.delivery_percent}% · {Number(stopQuote.delivered_results).toLocaleString("en-NG")} / {Number(stopQuote.target_results).toLocaleString("en-NG")}</strong></div>
                  <div><b>CREATOR PAYMENTS COUNTED</b><strong>{money(stopQuote.creator_payments_counted)}</strong></div>
                  <div><b>PLATFORM COMMISSION ALREADY RETAINED</b><strong>{money(stopQuote.platform_fee_amount)}</strong></div>
                  <div><b>RETENTION TARGET ({stopQuote.retention_percent}%)</b><strong>{money(stopQuote.retention_amount)}</strong></div>
                  <div><b>COMMISSION REFUND</b><strong>{money(stopQuote.commission_refund_amount)}</strong></div>
                  <div><b>ELIGIBLE BALANCE AFTER SPEND</b><strong>{money(stopQuote.unspent_balance)}</strong></div>
                  <div><b>ADDITIONAL RETENTION</b><strong>{money(stopQuote.fee_amount)}</strong></div>
                  <div><b>ESTIMATED REFUND</b><strong>{money(stopQuote.refund_amount)}</strong></div>
                </div>
                <p><b>Closing is permanent.</b> The retention tier is calculated from verified delivery against your target and original confirmed funding. Creator payouts and platform commission already retained count toward the target. If the commission exceeds the required retention, the excess is included in the refund. Additional retention is only the amount needed to reach the target, recalculated when you confirm.</p>
                <div className="infoBox"><b>Cancellation retention tiers</b><p>Below 20% delivery: 0% · 20–29%: 30% · 30–39%: 40% · 40–49%: 50% · 50–59%: 70% · 60–69%: 80% · 70–79%: 90% · 80–100%: 100% of original confirmed funding retained in total.</p></div>
                {stopQuote.creator_payments_counted > stopQuote.retention_amount && <div className="infoBox"><b>Already-paid creator payouts exceed this tier.</b><p>Creator payments cannot be reversed. AdBridge refunds any platform commission above the retention target, but your final retained amount may still exceed the target because creators have already been paid.</p></div>}
                <p>Confirming closes the campaign and starts Paystack refund processing for eligible Paystack-funded campaigns. Other payment methods remain in the admin settlement queue. The amount is not marked refunded until Paystack confirms processing. Pending creator delivery or fraud review can affect final settlement.</p>
              </>
            )}
            <div className="choiceRow" style={{ marginTop: 20 }}>
              <button className="primary" type="button" disabled={!!busy} onClick={() => void confirmStop()}>
                {busy ? "Processing…" : stopQuote.action === "paused" ? "Yes, pause campaign" : "Yes, close and request refund"}
              </button>
              <button className="secondary" type="button" disabled={!!busy} onClick={() => setStopQuote(null)}>No, keep the current campaign status</button>
            </div>
          </section>
        </div>
      )}
    </main>
  );
}
