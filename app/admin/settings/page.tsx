"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";

export default function Settings() {
  const [allow, setAllow] = useState(true);
  const [verify, setVerify] = useState(false);
  const [commission, setCommission] = useState("10");
  const [fxRate, setFxRate] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savingFx, setSavingFx] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    async function load() {
      if (!supabase) { setError("Database connection is not ready."); setLoading(false); return; }
      const { data: { user }, error: authError } = await supabase.auth.getUser();
      if (authError || !user) { window.location.href = "/login"; return; }
      const { data: profile, error: profileError } = await supabase.from("profiles").select("role").eq("id", user.id).maybeSingle();
      if (profileError || profile?.role !== "admin") { window.location.href = "/"; return; }
      const { data, error: settingsError } = await supabase.from("platform_settings").select("*").eq("id", 1).maybeSingle();
      if (settingsError) setError("We couldn't load platform settings.");
      if (data) {
        setAllow(data.allow_new_campaigns);
        setVerify(data.require_creator_verification);
        setCommission(String(data.platform_commission ?? 10));
      }
      const { data: fx, error: fxError } = await supabase.from("platform_payout_settings").select("usd_to_ngn_rate").eq("id", 1).maybeSingle();
      if (fxError) setError("Payout exchange-rate settings could not be loaded.");
      if (fx?.usd_to_ngn_rate) setFxRate(String(fx.usd_to_ngn_rate));
      setLoading(false);
    }
    void load();
  }, []);

  async function saveFx() {
    if (!supabase) return;
    const rate = Number(fxRate);
    if (!Number.isFinite(rate) || rate <= 0) { setError("Enter a valid positive USD to NGN exchange rate."); return; }
    setSavingFx(true); setError(""); setMessage("");
    const { error: saveError } = await supabase.rpc("admin_set_payout_fx_rate", { p_usd_to_ngn_rate: rate });
    if (saveError) setError(saveError.message || "Could not save payout exchange rate.");
    else setMessage("Payout exchange rate saved. New withdrawal requests will snapshot this rate.");
    setSavingFx(false);
  }

  async function save() {
    if (!supabase) return;
    const value = Number(commission);
    if (!Number.isFinite(value) || value < 0 || value > 100) { setError("Commission must be between 0% and 100%."); return; }
    setSaving(true); setError(""); setMessage("");
    const { error: saveError } = await supabase.from("platform_settings").upsert({
      id: 1, allow_new_campaigns: allow, require_creator_verification: verify,
      platform_commission: value, updated_at: new Date().toISOString(),
    }, { onConflict: "id" });
    if (saveError) setError("We couldn't save settings.");
    else setMessage("Platform settings saved.");
    setSaving(false);
  }

  if (loading) return <main className="formPage"><div className="formCard"><h1>Loading settings…</h1></div></main>;
  return <main className="formPage">
    <Link href="/admin" className="back">← Admin</Link>
    <div className="formCard wide">
      <span className="eyebrow">ADMIN · SETTINGS</span><h1>Platform <em>controls.</em></h1><p>Manage the rules that affect the whole AdBridge marketplace.</p>
      <div className="statsGrid"><div><b>Campaigns</b><strong>{allow ? "OPEN" : "PAUSED"}</strong><small>New advertiser campaigns</small></div><div><b>Verification</b><strong>{verify ? "ON" : "OFF"}</strong><small>Creator verification requirement</small></div><div><b>Commission</b><strong>{commission}%</strong><small>Platform commission</small></div></div>
      <label>Allow new campaigns</label><div className="choices compact"><button type="button" className={allow ? "selected" : ""} onClick={() => setAllow(true)}>On</button><button type="button" className={!allow ? "selected" : ""} onClick={() => setAllow(false)}>Off</button></div>
      <label>Require creator verification</label><div className="choices compact"><button type="button" className={verify ? "selected" : ""} onClick={() => setVerify(true)}>Yes</button><button type="button" className={!verify ? "selected" : ""} onClick={() => setVerify(false)}>No</button></div>
      <label>Platform commission (%)</label><input className="textInput" inputMode="decimal" min="0" max="100" value={commission} onChange={e => setCommission(e.target.value)} placeholder="10"/>
      <div className="infoBox"><h3>Withdrawal exchange rate</h3><p>Enter the verified NGN amount for US$1. This rate converts the first-withdrawal minimum of $50 and later minimum of $20 into naira. Each request records the rate used. Do not enter an estimated rate.</p><label>1 USD = how many NGN?</label><input className="textInput" inputMode="decimal" value={fxRate} onChange={e => setFxRate(e.target.value)} placeholder="Enter verified rate"/><button className="secondary" disabled={savingFx} onClick={() => void saveFx()}>{savingFx ? "Saving rate…" : "Save payout FX rate"}</button></div>
      <div className="infoBox"><h3>Campaign closure and refund policy</h3><p>Pausing is always free: 0% fee, and unspent funds stay reserved. Permanent closure applies the retention tier based on verified delivery against the campaign target. Creator payouts and platform commission already retained count toward the retention target. Excess commission is refunded if existing retention exceeds the tier, and additional retention is only the amount needed to reach the target.</p><p><b>Verified delivery retention tiers</b></p><ul><li>Below 20% delivered: 0%</li><li>20–29%: 30%</li><li>30–39%: 40%</li><li>40–49%: 50%</li><li>50–59%: 70%</li><li>60–69%: 80%</li><li>70–79%: 90%</li><li>80–100%: 100% of original confirmed funding retained in total</li></ul><p>The advertiser sees the verified-delivery percentage, total retention target, additional retention and estimated refund before confirmation. These tiers are fixed and cannot be manually overridden.</p></div>
      <div className="infoBox"><h3>What this controls</h3><p>Commission is stored centrally for future payment calculations. Campaign availability affects new campaigns only; existing campaigns remain available. Creator verification can be enforced when that flow is connected.</p></div>
      {error && <div className="successBox" role="alert">{error}</div>}{message && <div className="successBox">✓ {message}</div>}
      <button className="primary" disabled={saving} onClick={() => void save()}>{saving ? "Saving…" : "Save platform settings"}</button>
    </div>
  </main>;
}
