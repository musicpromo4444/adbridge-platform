"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";

type WalletEntry = {
  id: string;
  campaign_id: string | null;
  entry_type: "credit" | "debit";
  reason: string;
  amount: number;
  currency: "NGN";
  reference: string;
  description: string | null;
  created_at: string;
};

type WalletSummary = {
  balance: number;
  credits_total: number;
  debits_total: number;
  currency: "NGN";
  entries: WalletEntry[];
};

const empty: WalletSummary = {
  balance: 0,
  credits_total: 0,
  debits_total: 0,
  currency: "NGN",
  entries: [],
};
const naira = (amount: number) =>
  "₦" + Number(amount || 0).toLocaleString("en-NG", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const reasonLabels: Record<string, string> = {
  campaign_surplus: "Unused campaign budget",
  campaign_funding: "Campaign funding",
  manual_adjustment: "Account adjustment",
  refund: "Wallet refund",
};
const reasonLabel = (reason: string) => reasonLabels[reason] || reason.replaceAll("_", " ");

export default function AdvertiserWalletPage() {
  const [summary, setSummary] = useState<WalletSummary>(empty);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");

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
    try {
      const { data: { user }, error: authError } = await supabase.auth.getUser();
      if (authError || !user) {
        window.location.href = "/login";
        return;
      }
      const { data, error: walletError } = await supabase.rpc("get_my_advertiser_wallet_summary");
      if (walletError) {
        setError("Your advertiser wallet could not be loaded. Please refresh and try again.");
        return;
      }
      setSummary({ ...empty, ...(data || {}), entries: (data?.entries || []) as WalletEntry[] });
    } catch {
      setError("AdBridge could not be reached. Check your connection and refresh the wallet.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void load(true);
  }, [load]);

  useEffect(() => {
    if (!supabase) return;
    let channel: ReturnType<NonNullable<typeof supabase>["channel"]> | null = null;
    let disposed = false;
    void (async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user || disposed) return;
      channel = supabase
        .channel("advertiser-wallet-" + user.id)
        .on("postgres_changes", {
          event: "*",
          schema: "public",
          table: "advertiser_wallet_transactions",
          filter: "advertiser_id=eq." + user.id,
        }, () => { void load(false); })
        .subscribe();
    })();
    return () => {
      disposed = true;
      if (channel && supabase) void supabase.removeChannel(channel);
    };
  }, [load]);

  return (
    <main className="formPage">
      <Link href="/advertiser" className="back">← Advertiser Dashboard</Link>
      <div className="formCard wide">
        <span className="eyebrow">ADVERTISER WALLET</span>
        <h1>Your campaign <em>balance.</em></h1>
        <p>Unused net delivery funds are credited here when a campaign completes. Campaign cancellations follow the separate refund process.</p>
        {error && <div className="errorBox" role="alert">{error}</div>}
        <div className="choiceRow">
          <span className="fieldHint">Ledger updates automatically when campaign balances are settled.</span>
          <button className="secondary" type="button" disabled={refreshing} onClick={() => void load(false)}>
            {refreshing ? "Refreshing…" : "Refresh wallet"}
          </button>
        </div>
        <section className="statsGrid">
          <div><b>WALLET BALANCE</b><strong>{loading ? "—" : naira(summary.balance)}</strong></div>
          <div><b>TOTAL CREDITS</b><strong>{loading ? "—" : naira(summary.credits_total)}</strong></div>
          <div><b>TOTAL DEBITS</b><strong>{loading ? "—" : naira(summary.debits_total)}</strong></div>
        </section>
        <h2>Wallet activity</h2>
        {loading ? <p>Loading wallet activity…</p> : summary.entries.length === 0 ? (
          <div className="notificationEmpty">
            <h3>No wallet activity yet</h3>
            <p>Unused net funds from completed campaigns will appear here automatically.</p>
          </div>
        ) : (
          <div className="tableWrap">
            <table>
              <thead><tr><th>Activity</th><th>Campaign</th><th>Date</th><th>Amount</th><th>Status</th></tr></thead>
              <tbody>
                {summary.entries.map(entry => (
                  <tr key={entry.id}>
                    <td><b>{reasonLabel(entry.reason)}</b><small>{entry.description || entry.reference}</small></td>
                    <td>{entry.campaign_id ? <Link href={"/advertiser/results?campaign=" + entry.campaign_id}>View campaign</Link> : "—"}</td>
                    <td>{new Date(entry.created_at).toLocaleString()}</td>
                    <td className={entry.entry_type === "credit" ? "positive" : ""}>{entry.entry_type === "credit" ? "+" : "−"}{naira(entry.amount)}</td>
                    <td>{entry.entry_type === "credit" ? "Available" : "Used"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </main>
  );
}
