# AdBridge

AdBridge connects **Advertisers** with **Creators**. A Creator chooses how to participate: social-media promotion, or verified website/app ad inventory. These are options inside one Creator account—not separate Publisher accounts.

## Core workflows
- Advertisers create campaigns, fund them, monitor verified delivery, and manage pause/stop/cancel controls with clear refund/penalty disclosures.
- Creators discover work, submit social posts, or register websites/apps for approval and ad placement.
- No advertiser–creator private chat, proposals, or identity sharing.
- Ranking/leaderboard feature is removed from current scope.
- Admin reviews campaigns, user verification, submissions, inventory, fraud flags, refunds, withdrawals, and platform configuration.

## Roles
Only two customer account types: **advertiser** and **creator**. Website/app inventory is a Creator capability. Admin is a privileged platform role.

## Admin bootstrap
1. Set a strong one-time `ADMIN_BOOTSTRAP_SECRET` in Supabase Edge Function secrets.
2. Register the owner account and confirm email.
3. Sign in, open `/bootstrap-admin`, and submit the secret.
4. Database grants admin only if no admin exists.
5. Remove the secret immediately afterward.

## Development
Node.js 22+ and npm: `npm install`, `npm run dev`. Validate with `npx tsc --noEmit` and `npm run build`.

## Environment
Vercel: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `ADBRIDGE_PROXY_SECRET`.

Supabase Edge Function secrets as needed: `PAYSTACK_SECRET_KEY`, `APP_URL`, `AI_API_KEY`, optional `AI_BASE_URL`/`AI_MODEL`, `CPA_POSTBACK_SECRET`, one-time `ADMIN_BOOTSTRAP_SECRET`, and OAuth client credentials for supported providers. Never expose service-role, payment, OAuth, or signing secrets in public variables or browser code.

## Payment and delivery safeguards
- Funding is confirmed server-side and by signed webhook before ledger credit.
- Raw events and tracking-link clicks do not automatically count as verified views.
- Social metrics require supported authorization/ownership checks; website/app events require approved inventory and server-side signatures.
- Assessment, duplicate checks, rate limits and fraud holds gate payable results.
- Campaign funding, refunds and payouts are ledger recorded.
- Configure Paystack webhook at Supabase Edge Functions `paystack-webhook`; test transactions before live activation.

## Launch readiness (manual testing and secrets excluded from build status)
- Auth, recovery, advertiser/creator role access and creator verification.
- Campaign creation, funding, review, delivery caps, pause/stop disclosures and refund calculations.
- Creator acceptance/submission/review and website/app inventory approval/placement.
- Social OAuth and metric verification for enabled platforms.
- Signed event ingestion, fraud holds/releases, ledger reconciliation and withdrawals.
- Notifications, reports, privacy/terms, responsive UI and deployment.

Credentials being present is not proof of a working integration. Test end-to-end before launch. Legal pages are drafts and require local legal review.
