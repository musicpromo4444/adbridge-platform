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
  currency: string;
  reference: string | null;
  description: string | null;
  created_at: string;
};
type WalletSummary = {
  balance: number;
  credits_total: number;
  debits_total: number;
  currency: string;
  entries: WalletEntry[];
};

const money = (value: number) =>
  "₦" + Number(value || 0).toLocaleString("en-NG", { maximumFractionDigits: 2 });
const readable = (value: string) => value.replaceAll("_", " ");

export default function AdvertiserWallet() {
  const [wallet, setWallet] = useState<WalletSummary | null>(null);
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

    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) {
      window.location.href = "/login";
      return;
    }

    const { data: profile, error: profileError } = await supabase
      .from("profiles")
      .select("role")
      .eq("id", user.id)
      .maybeSingle();
    if (profileError) {
      setError("We couldn't verify your advertiser account. Please refresh and try again.");
      setLoading(false);
      setRefreshing(false);
      return;
    }
    if (profile?.role !== "advertiser") {
      window.location.href = profile?.role === "creator" ? "/creator" : "/";
      return;
    }

    const { data, error: walletError } = await supabase.rpc("get_my_advertiser_wallet_summary");
    if (walletError || !data) {
      setError("Your wallet balance could not be verified. No estimated balance is being shown.");
      setWallet(null);
    } else {
      setWallet(data as WalletSummary);
    }
    setLoading(false);
    setRefreshing(false);
  }, []);

  useEffect(() => {
    void load(true);
  }, [load]);

  useEffect(() => {
    let channel: ReturnType<NonNullable<typeof supabase>["channel"]> | null = null;
    let disposed = false;
    async function connect() {
      if (!supabase) return;
      const { data: { user } } = await supabase.auth.getUser();
      if (!user || disposed) return;
      channel = supabase
        .channel(`advertiser-wallet-${user.id}`)
        .on("postgres_changes", {
          event: "*",
          schema: "public",
          table: "advertiser_wallet_transactions",
          filter: `advertiser_id=eq.${user.id}`
        }, () => { void load(false); })
        .subscribe();
    }
    void connect();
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
        <h1>Your campaign <em>wallet.</em></h1>
        <p>Eligible unspent campaign surplus is recorded here separately from funds still reserved for campaign delivery and creator payouts.</p>
        <div className="choiceRow">
          <button type="button" className="secondary" onClick={() => void load()} disabled={loading || refreshing}>
            {refreshing ? "Refreshing…" : "Refresh wallet"}
          </button>
        </div>
        {error && <div className="errorBox" role="alert">{error}</div>}
        <section className="statsGrid" aria-label="Wallet balances">
          <div><b>AVAILABLE WALLET BALANCE</b><strong>{loading || !wallet ? "—" : money(wallet.balance)}</strong><small>Verified wallet ledger balance</small></div>
          <div><b>TOTAL CREDITS</b><strong>{loading || !wallet ? "—" : money(wallet.credits_total)}</strong><small>Campaign surplus credits</small></div>
          <div><b>TOTAL DEBITS</b><strong>{loading || !wallet ? "—" : money(wallet.debits_total)}</strong><small>Recorded wallet debits</small></div>
        </section>
        <div className="sectionHead">
          <h2>Wallet activity</h2>
          <small>Latest 50 ledger entries</small>
        </div>
        {loading && <div className="successBox">Loading your verified wallet ledger…</div>}
        {!loading && wallet && wallet.entries.length === 0 && (
          <div className="successBox">No wallet transactions have been recorded yet. Eligible campaign surplus will appear here when credited.</div>
        )}
        {!loading && wallet?.entries.map(entry => (
          <article className="campaign" key={entry.id}>
            <div className="campaignIcon">{entry.entry_type === "credit" ? "＋" : "−"}</div>
            <div className="campaignInfo">
              <b>{entry.description || readable(entry.reason)}</b>
              <small>{readable(entry.reason)} · {new Date(entry.created_at).toLocaleString()}</small>
              {entry.reference && <small>Reference: {entry.reference}</small>}
            </div>
            <strong>{entry.entry_type === "credit" ? "+" : "−"}{money(entry.amount)}</strong>
          </article>
        ))}
        <div className="infoBox">
          <b>Wallet and campaign funds are different</b>
          <p>Campaign escrow remains reserved for approved delivery and creator payouts. Only surplus transferred into the wallet ledger is included in this balance. This page does not treat pending refunds or unconfirmed payments as wallet credits.</p>
        </div>
      </div>
    </main>
  );
}
