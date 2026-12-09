import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Help Center",
  description: "How advertisers and creators use AdBridge.",
};

export default function Help() {
  return (
    <main className="dashboard">
      <div className="topbar"><Link href="/">← AdBridge</Link></div>
      <section className="hero">
        <p className="eyebrow">HELP CENTER</p>
        <h1>How AdBridge works</h1>
        <p>
          AdBridge connects advertisers with creators. Advertisers fund campaigns;
          creators deliver approved social posts or website and app placements.
          Campaign reviews, measurement and payment eligibility are managed through
          the platform.
        </p>
      </section>

      <div className="grid">
        <div className="card">
          <h2>Advertisers</h2>
          <p>Create a campaign, choose its delivery format and payment model, set the budget, fund it through the available checkout, and monitor verified results.</p>
          <Link href="/advertiser">Open advertiser workspace →</Link>
        </div>
        <div className="card">
          <h2>Creators</h2>
          <p>Connect supported social accounts, discover suitable campaigns, review the requirements, complete any campaign understanding check, publish your work and submit the public post link.</p>
          <Link href="/creator">Open creator workspace →</Link>
        </div>
        <div className="card">
          <h2>Creator website and app placements</h2>
          <p>Creators can also register a website, web app, Android app or iOS app they own. After property verification, apply for compatible campaigns and complete the server-side ad delivery and event-signing setup.</p>
          <Link href="/creator/publishing">Open creator placements →</Link>
        </div>
        <div className="card">
          <h2>Verified measurement</h2>
          <p>AdBridge distinguishes raw activity from verified results. A tracking-link click is not a video view. Social metrics require supported platform evidence; website and app events require approved creator properties and valid server signatures.</p>
        </div>
        <div className="card">
          <h2>Funding and payouts</h2>
          <p>Campaign funding must be confirmed before delivery can become payable. Creator earnings are subject to event verification, fraud review, campaign budget and payout-method checks. A displayed balance is not a promise of instant bank settlement.</p>
        </div>
        <div className="card">
          <h2>Campaign reviews</h2>
          <p>Campaigns are reviewed before launch. If a campaign needs changes, the advertiser receives the reason and correction requirements. Approved campaigns can launch after the scheduled notice period.</p>
        </div>
      </div>
    </main>
  );
}
