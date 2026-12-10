"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabase";
import AdPlacement from "@/components/AdPlacement";
import NotificationBell from "@/components/NotificationBell";

type Campaign = {
  id: string;
  name: string;
  goal: string;
  platform: string | null;
  status: string;
  max_budget: number | null;
  funded_amount: number | null;
  desired_results: number | null;
  payment_method: string | null;
  created_at: string;
  target_country: string | null;
  admin_review_status: string;
  review_reason: string | null;
  correction_required: string | null;
  scheduled_launch_at: string | null;
};
type Submission = { campaign_id: string; status: string };
type BudgetSummary = { held_funding:number; committed_spend:number; remaining_budget:number };
type WalletSummary = { balance:number; credits_total:number; debits_total:number };

const money = (value: number) =>
  "₦" + value.toLocaleString("en-NG", { maximumFractionDigits: 2 });
const readable = (value: string) => value.replaceAll("_", " ");
const countryName = (code: string | null) => ({NG:"Nigeria",GH:"Ghana",KE:"Kenya",ZA:"South Africa",UG:"Uganda",TZ:"Tanzania",RW:"Rwanda",EG:"Egypt",MA:"Morocco",US:"United States",GB:"United Kingdom",CA:"Canada",AU:"Australia",AE:"United Arab Emirates",IN:"India",DE:"Germany",FR:"France",BR:"Brazil"} as Record<string,string>)[code || ""] || "International";

export default function Advertiser() {
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [submissions, setSubmissions] = useState<Submission[]>([]);
  const [budgetRows, setBudgetRows] = useState<BudgetSummary[]>([]);
  const [budgetReady, setBudgetReady] = useState(false);
  const [walletSummary, setWalletSummary] = useState<WalletSummary | null>(null);
  const [walletReady, setWalletReady] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [name, setName] = useState("Advertiser");
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);

  const load = useCallback(async (initial = false) => {
    if (!supabase) {
      setError("AdBridge database is not connected.");
      setLoading(false);
      setRefreshing(false);
      return;
    }
    if (initial) setLoading(true);
    else setRefreshing(true);
    setError("");
    setBudgetReady(false);
    setWalletReady(false);

    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) {
      window.location.href = "/login";
      return;
    }

    const [campaignResult, profileResult, budgetResult, walletResult] = await Promise.all([
      supabase.from("campaigns")
        .select("id,name,goal,platform,status,max_budget,funded_amount,desired_results,payment_method,created_at,target_country,admin_review_status,review_reason,correction_required,scheduled_launch_at")
        .eq("advertiser_id", user.id)
        .order("created_at", { ascending: false }),
      supabase.from("profiles").select("display_name,role").eq("id", user.id).maybeSingle(),
      supabase.rpc("get_my_campaign_budget_summary"),
      supabase.rpc("get_my_advertiser_wallet_summary")
    ]);

    if (profileResult.error) {
      setError("We could not verify your advertiser account. Please refresh and try again.");
      setLoading(false);
      setRefreshing(false);
      return;
    }
    if (!profileResult.data || profileResult.data.role !== "advertiser") {
      window.location.href = profileResult.data?.role === "creator" ? "/creator" : "/";
      return;
    }

    if (campaignResult.error) {
      setError("We couldn't load your campaigns. Please refresh and try again.");
      setLoading(false);
      setRefreshing(false);
      return;
    }

    const owned = (campaignResult.data || []) as Campaign[];
    let submissionRows: Submission[] = [];
    if (owned.length) {
      const result = await supabase.from("submissions")
        .select("campaign_id,status")
        .in("campaign_id", owned.map(c => c.id));
      if (result.error) {
        setError("Campaigns loaded, but submission summaries could not be loaded.");
      } else {
        submissionRows = (result.data || []) as Submission[];
      }
    }

    setCampaigns(owned);
    setSubmissions(submissionRows);
    if (!budgetResult.error) {
      setBudgetRows((budgetResult.data || []) as BudgetSummary[]);
      setBudgetReady(true);
    } else {
      setBudgetRows([]);
      setBudgetReady(false);
      setError("Campaigns loaded, but confirmed budget balances could not be verified. Refresh to retry.");
    }
    if (!walletResult.error && walletResult.data) {
      setWalletSummary(walletResult.data as WalletSummary);
      setWalletReady(true);
    } else {
      setWalletSummary(null);
      setWalletReady(false);
      setError("Campaigns loaded, but your available wallet balance could not be verified.");
    }
    setName(profileResult.data?.display_name || user.email?.split("@")[0] || "Advertiser");
    setUpdatedAt(new Date());
    setLoading(false);
    setRefreshing(false);
  }, []);

  useEffect(() => {
    void load(true);
  }, [load]);

  // Live refresh on advertiser-owned campaigns and submission status changes.
  useEffect(() => {
    let channel: ReturnType<NonNullable<typeof supabase>["channel"]> | null = null;
    let disposed = false;
    async function connect() {
      if (!supabase) return;
      const { data: { user } } = await supabase.auth.getUser();
      if (!user || disposed) return;
      channel = supabase.channel(`advertiser-dashboard-${user.id}`)
        .on("postgres_changes", { event: "*", schema: "public", table: "campaigns", filter: `advertiser_id=eq.${user.id}` }, () => { void load(false); })
        .on("postgres_changes", { event: "*", schema: "public", table: "submissions" }, () => { void load(false); })
        .on("postgres_changes", { event: "*", schema: "public", table: "campaign_payments" }, () => { void load(false); })
        .subscribe();
    }
    void connect();
    return () => { disposed = true; if (channel && supabase) void supabase.removeChannel(channel); };
  }, [load]);

  const stats = useMemo(() => ({
    total: campaigns.length,
    active: campaigns.filter(c => c.status === "active").length,
    funded: budgetRows.reduce((n, row) => n + Number(row.held_funding || 0), 0),
    remaining: budgetRows.reduce((n, row) => n + Number(row.remaining_budget || 0), 0),
    committed: budgetRows.reduce((n, row) => n + Number(row.committed_spend || 0), 0),
    awaitingReview: submissions.filter(s => s.status === "waiting").length,
    approved: submissions.filter(s => s.status === "approved").length
  }), [campaigns, submissions, budgetRows]);

  return (
    <main className="dashboard">
      <div className="dashTop">
        <Link href="/" className="back">← AdBridge</Link>
        <span className="testBadge">ADVERTISER WORKSPACE</span>
        <NotificationBell />
      </div>

      <section className="dashHero">
        <div>
          <span className="eyebrow">ADVERTISER DASHBOARD</span>
          <h1>Welcome back,<br /><em>{name}.</em></h1>
          <p>Launch campaigns, manage budgets and follow verified advertising performance from one place.</p>
          {updatedAt && <small>Last updated {updatedAt.toLocaleTimeString()}</small>}
        </div>
        <div className="choiceRow">
          <button className="secondary" type="button" onClick={() => void load()} disabled={loading || refreshing}>
            {refreshing ? "Refreshing…" : "Refresh dashboard"}
          </button>
          <Link className="primary" href="/advertiser/new">＋ Create a campaign</Link>
        </div>
      </section>

      <AdPlacement placementKey="main_feed" />

      {error && <div className="errorBox" role="alert">{error}</div>}

      <section className="statsGrid" aria-label="Campaign overview">
        <div><b>CAMPAIGNS</b><strong>{loading ? "—" : stats.total}</strong><small>All your campaigns</small></div>
        <div><b>ACTIVE</b><strong>{loading ? "—" : stats.active}</strong><small>Currently running</small></div>
        <div><b>FUNDS CONFIRMED</b><strong>{loading || !budgetReady ? "—" : money(stats.funded)}</strong><small>Recorded campaign funding</small></div>
        <div><b>REMAINING FUNDED BUDGET</b><strong>{loading || !budgetReady ? "—" : money(stats.remaining)}</strong><small>Confirmed funds less committed payouts</small></div>
        <div><b>COMMITTED CREATOR PAYOUTS</b><strong>{loading || !budgetReady ? "—" : money(stats.committed)}</strong><small>Pending, approved or released ledger amounts</small></div>
        <div><b>AVAILABLE WALLET BALANCE</b><strong>{loading || !walletReady || !walletSummary ? "—" : money(Number(walletSummary.balance || 0))}</strong><small>Verified campaign surplus available in your wallet</small></div>
        <div><b>AWAITING REVIEW</b><strong>{loading ? "—" : stats.awaitingReview}</strong><small>Submissions awaiting AdBridge</small></div>
        <div><b>APPROVED WORK</b><strong>{loading ? "—" : stats.approved}</strong><small>Submissions approved by review</small></div>
      </section>

      <div className="dashGrid">
        <section>
          <div className="sectionHead">
            <h2>Your campaigns</h2>
            <Link href="/advertiser/campaigns">View all campaigns →</Link>
          </div>
          {loading && <div className="successBox">Loading your campaigns…</div>}
          {!loading && campaigns.slice(0, 5).map(c => (
            <article className="campaign" key={c.id}>
              <div className="campaignIcon">✦</div>
              <div className="campaignInfo">
                <b>{c.name}</b>
                <small>{readable(c.goal)} · {c.platform || "Multiple platforms"} · Target: {countryName(c.target_country)}</small>
                <small>Funded {money(Number(c.funded_amount || 0))} of {money(Number(c.max_budget || 0))}</small>
              </div>
              <strong>{Number(c.desired_results || 0).toLocaleString()} target</strong>
              <span className={c.status === "active" ? "live" : "review"}>{readable(c.status)}</span>
              <span className={c.admin_review_status === "approved" ? "live" : c.admin_review_status === "rejected" ? "review" : "review"}>{c.admin_review_status === "approved" ? "AdBridge approved" : c.admin_review_status === "rejected" ? "Changes required" : "Awaiting AdBridge review"}</span>
              {c.review_reason && <small className="campaignReviewNote">{c.review_reason}{c.correction_required ? " · Required correction: " + c.correction_required : ""}</small>}
              {c.scheduled_launch_at && c.admin_review_status === "approved" && <small>Scheduled launch: {new Date(c.scheduled_launch_at).toLocaleString()}</small>}
              <Link href={"/advertiser/results?campaign=" + c.id}>Results →</Link>
            </article>
          ))}
          {!loading && !error && campaigns.length === 0 && (
            <div className="successBox">You haven't created a campaign yet. Create your first campaign to get started.</div>
          )}
        </section>
        <aside>
          <span className="eyebrow">CAMPAIGN CONTROL</span>
          <h3>{stats.awaitingReview} submissions awaiting review</h3>
          <p>Follow AdBridge review progress, inspect verified results and manage campaign status.</p>
          <Link href="/advertiser/review">Review campaign activity →</Link>
          <div className="asideDivider" />
          <Link href="/advertiser/delivery">Creator website & app delivery →</Link>
          <div className="asideDivider" />
          <Link href="/advertiser/campaigns">Manage campaigns →</Link>
          <div className="asideDivider" />
          <Link href="/advertiser/budget">Campaign budget control →</Link>
        </aside>
      </div>

      <section className="quick">
        <h2>Manage your advertising</h2>
        <div className="quickGrid">
          <Link href="/advertiser/new"><b>＋</b><span>Create campaign</span><small>Set your brief, audience and budget</small></Link>
          <Link href="/advertiser/campaigns"><b>▤</b><span>All campaigns</span><small>Edit drafts, pause or close campaigns</small></Link>
          <Link href="/advertiser/delivery"><b>▶</b><span>Creator website & app delivery</span><small>Creator website/app placements, campaign delivery setup and readiness</small></Link>
          <Link href="/advertiser/review"><b>✓</b><span>Campaign review</span><small>See AdBridge's review progress</small></Link>
          <Link href="/advertiser/results"><b>↗</b><span>Campaign results</span><small>Track verified views, clicks and conversions</small></Link>
          <Link href="/advertiser/analytics"><b>▥</b><span>Analytics</span><small>Performance across your campaigns</small></Link>
          <Link href="/reports"><b>▤</b><span>Reports</span><small>Export campaign performance and funding</small></Link>
          <Link href="/advertiser/billing"><b>₦</b><span>Billing & payments</span><small>Confirmed funding and refunds</small></Link>
          <Link href="/advertiser/wallet"><b>◉</b><span>Advertiser wallet</span><small>Eligible campaign surplus and wallet ledger</small></Link>
          <Link href="/advertiser/budget"><b>↗</b><span>Budget control</span><small>Confirmed funds, committed payouts and remaining balance</small></Link>
          <Link href="/notifications"><b>◉</b><span>Notifications</span><small>Campaign funding, delivery and review updates</small></Link>
          <Link href="/integrations"><b>↔</b><span>Integration hub</span><small>Tracking and publisher integrations</small></Link>
        </div>
      </section>
    </main>
  );
}
