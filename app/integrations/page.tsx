import Link from "next/link";

export default function IntegrationsHub() {
  return (
    <main className="dashboard">
      <div className="dashTop">
        <Link href="/" className="back">← AdBridge</Link>
        <span className="testBadge">INTEGRATIONS & TRACKING</span>
        <Link href="/notifications" className="switch">Notifications →</Link>
      </div>

      <section className="hero">
        <p className="eyebrow">CONNECT · VERIFY · MEASURE</p>
        <h1>AdBridge <em>Integration Hub</em></h1>
        <p>
          Creators can connect social accounts or register eligible websites and apps
          for approved campaign placements. Advertisers can review verified campaign
          results. AdBridge does not provide creator–advertiser chat.
        </p>
      </section>

      <div className="quickGrid">
        <Link href="/creator/connections">
          <b>◎</b>
          <span>Social account connections</span>
          <small>Connect eligible TikTok, YouTube, Instagram, Facebook, X and Snapchat accounts for platform metric verification.</small>
        </Link>
        <Link href="/creator/publishing">
          <b>▣</b>
          <span>Creator website & app placements</span>
          <small>Register a website, web app or mobile app, verify ownership and apply for compatible campaigns.</small>
        </Link>
        <Link href="/creator/publishing/integration">
          <b>⌘</b>
          <span>Creator tracking integration</span>
          <small>Connect your approved property, serve eligible campaign formats and send signed delivery events.</small>
        </Link>
        <Link href="/advertiser/results">
          <b>↗</b>
          <span>Verified campaign results</span>
          <small>Review verified views, clicks, conversions and creator website/app delivery separately from raw activity.</small>
        </Link>
        <Link href="/advertiser/analytics">
          <b>▥</b>
          <span>Campaign analytics</span>
          <small>Review aggregated performance across advertiser campaigns, using verified-only totals.</small>
        </Link>
        <Link href="/notifications">
          <b>🔔</b>
          <span>Notification center</span>
          <small>Receive updates about campaign reviews, funding, creator placements, verification and withdrawals.</small>
        </Link>
      </div>

      <section className="quick">
        <h2>Creator website and app placement sequence</h2>
        <div className="opps">
          <article>
            <b>1 · REGISTER</b>
            <h3>Add a website or app</h3>
            <p>Submit the public property URL, app identifier and the ad formats your property supports.</p>
          </article>
          <article>
            <b>2 · VERIFY</b>
            <h3>Confirm ownership</h3>
            <p>Complete the required ownership checks before applying for website or app campaigns.</p>
          </article>
          <article>
            <b>3 · APPLY</b>
            <h3>Choose compatible campaigns</h3>
            <p>Apply only to campaigns whose platforms, formats and delivery requirements match your property.</p>
          </article>
          <article>
            <b>4 · INTEGRATE</b>
            <h3>Serve and measure ads</h3>
            <p>Use the creator integration guide to serve approved ads and send signed tracking events.</p>
          </article>
        </div>
      </section>
    </main>
  );
}
