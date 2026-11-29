"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabase";
import AdPlacement from "@/components/AdPlacement";
import NotificationBell from "@/components/NotificationBell";

type Campaign = {
  id: string; name: string; goal: string; platform: string | null; status: string;
  max_budget: number | null; funded_amount: number | null; desired_results: number | null;
  payment_method: string | null; created_at: string;
};
type Submission = { campaign_id: string; status: string };
type Measurement = {
  campaign_id: string; verified_views: number; clicks_verified: number; conversions_verified: number;
  clicks_raw: number; confirmed_funding: number; open_fraud_flags: number;
};
const money = (value: number) => "₦" + value.toLocaleString("en-NG", { maximumFractionDigits: 2 });
const number = (value: number) => Number(value || 0).toLocaleString("en-NG");
const readable = (value: string) => value.replaceAll("_", " ");

export default function Advertiser() {
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [submissions, setSubmissions] = useState<Submission[]>([]);
  const [measurements, setMeasurements] = useState<Measurement[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [name, setName] = useState("Advertiser");
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);

  const load = useCallback(async (initial = false) => {
    if (!supabase) { setError("AdBridge database is not connected."); setLoading(false); setRefreshing(false); return; }
    if (initial) setLoading(true); else setRefreshing(true);
    setError("");
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) { window.location.href = "/login"; return; }
    const [campaignResult, profileResult, measurementResult] = await Promise.all([
      supabase.from("campaigns").select("id,name,goal,platform,status,max_budget,funded_amount,desired_results,payment_method,created_at").eq("advertiser_id", user.id).order("created_at", { ascending: false }),
      supabase.from("profiles").select("display_name,role").eq("id", user.id).maybeSingle(),
      supabase.rpc("get_advertiser_measurement_summary")
    ]);
    if (profileResult.error || profileResult.data?.role !== "advertiser") { window.location.href = "/"; return; }
    if (campaignResult.error) {
      setError("We couldn't load your campaigns. Please refresh and try again.");
      setCampaigns([]); setSubmissions([]); setMeasurements([]);
      setLoading(false); setRefreshing(false); return;
    }
    const owned = (campaignResult.data || []) as Campaign[];
    let submissionRows: Submission[] = [];
    if (owned.length) {
      const result = await supabase.from("submissions").select("campaign_id,status").in("campaign_id", owned.map(c => c.id));
      if (result.error) setError("Campaigns loaded, but submission summaries could not be loaded.");
      else submissionRows = (result.data || []) as Submission[];
    }
    setCampaigns(owned);
    setSubmissions(submissionRows);
    if (measurementResult.error) {
      setMeasurements([]);
      setError("Campaigns loaded, but verified performance totals are temporarily unavailable.");
    } else {
      const all = (measurementResult.data || []) as Measurement[];
      const ownedIds = new Set(owned.map(c => c.id));
      setMeasurements(all.filter(row => ownedIds.has(row.campaign_id)));
    }
    setName(profileResult.data?.display_name || user.email?.split("@")[0] || "Advertiser");
    setUpdatedAt(new Date());
    setLoading(false); setRefreshing(false);
  }, []);

  useEffect(() => { void load(true); }, [load]);

  const stats = useMemo(() => ({
    total: campaigns.length,
    active: campaigns.filter(c => c.status === "active").length,
    drafts: campaigns.filter(c => c.status === "draft").length,
    paused: campaigns.filter(c => c.status === "paused").length,
    awaitingReview: submissions.filter(s => s.status === "waiting").length,
    approved: submissions.filter(s => s.status === "approved").length,
    funded: campaigns.reduce((n, c) => n + Number(c.funded_amount || 0), 0),
    planned: campaigns.reduce((n, c) => n + Number(c.max_budget || 0), 0),
    views: measurements.reduce((n, r) => n + Number(r.verified_views || 0), 0),
    clicks: measurements.reduce((n, r) => n + Number(r.clicks_verified || 0), 0),
    conversions: measurements.reduce((n, r) => n + Number(r.conversions_verified || 0), 0),
    rawClicks: measurements.reduce((n, r) => n + Number(r.clicks_raw || 0), 0),
    fraudFlags: measurements.reduce((n, r) => n + Number(r.open_fraud_flags || 0), 0)
  }), [campaigns, submissions, measurements]);

  return (
    <main className="dashboard">
      <div className="dashTop">
        <Link href="/" className="back">← AdBridge</Link>
        <span className="testBadge">ADVERTISER WORKSPACE</span>
        <Link href="/creator" className="switch">Creator side →</Link><NotificationBell />
      </div>
      <section className="dashHero">
        <div>
          <span className="eyebrow">ADVERTISER DASHBOARD</span>
          <h1>Welcome back,<br /><em>{name}.</em></h1>
          <p>Launch campaigns, control your budget and track verified advertising performance from one place.</p>
          {updatedAt && <small>Last updated {updatedAt.toLocaleTimeString("en-NG")}</small>}
        </div>
        <div className="choiceRow">
          <button className="secondary" type="button" onClick={() => void load()} disabled={loading || refreshing}>{refreshing ? "Refreshing…" : "Refresh dashboard"}</button>
          <Link className="primary" href="/advertiser/new">＋ Create a campaign</Link>
        </div>
      </section>
      <AdPlacement placementKey="main_feed" />
      {error && <div className="successBox" role="alert">{error}</div>}

      <section className="statsGrid" aria-label="Campaign overview">
        <div><b>CAMPAIGNS</b><strong>{loading ? "—" : stats.total}</strong><small>All your campaigns</small></div>
        <div><b>ACTIVE</b><strong>{loading ? "—" : stats.active}</strong><small>Currently delivering</small></div>
        <div><b>DRAFTS</b><strong>{loading ? "—" : stats.drafts}</strong><small>Not yet launched</small></div>
        <div><b>PAUSED</b><strong>{loading ? "—" : stats.paused}</strong><small>Delivery paused</small></div>
        <div><b>CONFIRMED FUNDING</b><strong>{loading ? "—" : money(stats.funded)}</strong><small>Recorded campaign funding</small></div>
        <div><b>PLANNED BUDGET</b><strong>{loading ? "—" : money(stats.planned)}</strong><small>Campaign limits, not deposits</small></div>
      </section>
      <section className="statsGrid" aria-label="Verified performance">
        <div><b>VERIFIED VIEWS</b><strong>{loading ? "—" : number(stats.views)}</strong><small>Passed measurement checks</small></div>
        <div><b>VERIFIED CLICKS</b><strong>{loading ? "—" : number(stats.clicks)}</strong><small>{number(stats.rawClicks)} raw clicks recorded</small></div>
        <div><b>VERIFIED CONVERSIONS</b><strong>{loading ? "—" : number(stats.conversions)}</strong><small>Validated outcomes</small></div>
        <div><b>OPEN FRAUD FLAGS</b><strong>{loading ? "—" : number(stats.fraudFlags)}</strong><small>Under AdBridge review</small></div>
      </section>

      <div className="dashGrid">
        <section>
          <div className="sectionHead"><h2>Your campaigns</h2><Link href="/advertiser/campaigns">View all campaigns →</Link></div>
          {loading && <div className="successBox">Loading your campaigns…</div>}
          {!loading && campaigns.slice(0, 5).map(c => (
            <article className="campaign" key={c.id}>
              <div className="campaignIcon">✦</div>
              <div className="campaignInfo"><b>{c.name}</b><small>{readable(c.goal)} · {c.platform || "Multiple platforms"}</small><small>Funded {money(Number(c.funded_amount || 0))} of {money(Number(c.max_budget || 0))}</small></div>
              <strong>{number(Number(c.desired_results || 0))} target</strong>
              <span className={c.status === "active" ? "live" : "review"}>{readable(c.status)}</span>
              <Link href={"/advertiser/results?campaign=" + c.id}>Results →</Link>
            </article>
          ))}
          {!loading && !error && campaigns.length === 0 && <div className="successBox">You haven't created a campaign yet. <Link href="/advertiser/new">Create your first campaign →</Link></div>}
        </section>
        <aside>
          <span className="eyebrow">CAMPAIGN CONTROL</span>
          <h3>{stats.awaitingReview} submissions awaiting review</h3>
          <p>Follow creator work review, inspect verified results and manage campaign status.</p>
          <Link href="/advertiser/review">Review campaign activity →</Link>
          <div className="asideDivider" /><Link href="/advertiser/delivery">Delivery control centre →</Link>
          <div className="asideDivider" /><Link href="/advertiser/campaigns">Manage campaigns →</Link>
          <div className="asideDivider" /><Link href="/advertiser/budget">Campaign budget control →</Link>
        </aside>
      </div>

      <section className="quick">
        <h2>Manage your advertising</h2>
        <div className="quickGrid">
          <Link href="/advertiser/new"><b>＋</b><span>Create campaign</span><small>Set your brief, audience and budget</small></Link>
          <Link href="/advertiser/campaigns"><b>▤</b><span>All campaigns</span><small>Edit drafts, pause or close campaigns</small></Link>
          <Link href="/advertiser/delivery"><b>▶</b><span>Delivery control centre</span><small>Creator placements and campaign readiness</small></Link>
          <Link href="/advertiser/review"><b>✓</b><span>Campaign review</span><small>Review creator submissions</small></Link>
          <Link href="/advertiser/results"><b>↗</b><span>Campaign results</span><small>Track verified delivery and outcomes</small></Link>
          <Link href="/advertiser/analytics"><b>▥</b><span>Analytics</span><small>Performance across campaigns</small></Link>
          <Link href="/reports"><b>▤</b><span>Reports</span><small>Export performance and funding</small></Link>
          <Link href="/advertiser/billing"><b>₦</b><span>Billing & payments</span><small>Funding and refunds</small></Link>
          <Link href="/advertiser/budget"><b>↗</b><span>Budget control</span><small>Commission, delivery budget and remaining balance</small></Link>
          <Link href="/notifications"><b>◉</b><span>Notifications</span><small>Campaign and payment updates</small></Link>
          <Link href="/integrations"><b>↔</b><span>Integration hub</span><small>Tracking and Creator website/app integrations</small></Link>
        </div>
      </section>
    </main>
  );
}
