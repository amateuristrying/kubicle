# Private beta: hosting decision and launch checklist

Written 26 December 2026 for a private beta of about 100 invited users. Prices are list prices checked on this
date; confirm them in the account before provisioning.

## Where the code stands

Everything below already exists and passes locally (`npm run check`, `npm run test:integration`, `npm run build`):
hosted accounts with Better Auth, email verification and recovery codes over SES, PostgreSQL with row-level
security, private S3 documents with short-lived links, the reminder worker, daily verified backups, the Gmail
read-only connection with encrypted tokens, export and account deletion, and the scripted Lightsail, S3, SES and
budget setup in `infra/aws.mjs` (dry run unless `--apply`).

Added for the beta: a privacy policy (`/privacy`) and terms (`/terms`), linked from the site footer, the sign-up
form and the Gmail panel. Google's consent screen needs the privacy policy URL. The contact address comes from
`PRIVACY_EMAIL`, which Compose now requires.

What is missing is not code but accounts: no AWS resources, Google OAuth client, domain or deployment exist yet.

## Lightsail or Cloudflare Workers

| | A. Lightsail (as built) | B. Cloudflare Workers |
| --- | --- | --- |
| Code changes | None | Port the standalone Next.js server to Workers (OpenNext or the vinext beta), move the 5-second worker loop to a one-minute Cron Trigger, run migrations outside the request path, replace the Docker backup pipeline, slim the AWS SDK calls to fit the bundle limit |
| Database | PostgreSQL 17 on the same host, row-level security as tested | External managed PostgreSQL through Hyperdrive. Transaction-scoped role settings still work; session-level settings and advisory-lock migrations must move to a deploy step |
| Effort to staging | One working session with you present for AWS sign-in, DNS and approvals | Roughly one to two weeks, plus compatibility risk with Next.js 16 on Workers |
| Reliability | One host you patch; daily backups with weekly restore drills already scripted; a host failure means restoring from backup | No server to patch and no single host; relies on the database provider's availability and point-in-time recovery; cold starts on free database tiers |
| Monthly cost, one environment | About $12.26: 2 GB host $12, S3 and SES cents (see AWS.md) | About $5: Workers Paid for the 10 MiB bundle limit, plus a free-tier managed PostgreSQL until it outgrows the free storage; R2 free up to 10 GB |
| Staging plus production | About $24.50 | About $5 plus database plans |

**Recommendation: A for the beta.** It is finished, tested and documented, costs about $12 a month, and needs no
rewrite. Cloudflare still sits in front for DNS, TLS and access control (Free plan). Revisit Workers after the beta
if traffic, operations time or cost justify the port; the code's boundaries (storage adapter, worker handler,
identity interface) keep that option open.

## Gmail during the beta

`gmail.readonly` is a restricted scope. A public launch needs Google's app verification and an annual third-party
security assessment, which costs money and takes weeks. For the beta, keep the OAuth app in **Testing**:

- Up to 100 test users, each added by email in Google Auth Platform → Audience. That matches the beta size.
- Testers see Google's "unverified app" screen once.
- Tokens issued in Testing expire after 7 days, so testers reconnect Gmail weekly. Kubicle already shows
  "Gmail access expired or was denied. Disconnect and reconnect Gmail." when that happens.
- Everything else in Kubicle works without Gmail.

## Launch checklist (needs you)

1. **Decide**: Lightsail (recommended) or Workers; staging hostname and domain; sender domain for SES;
   `PRIVACY_EMAIL` (a monitored inbox); a monthly budget alert amount.
2. **AWS** (you sign in; never paste keys in chat): `aws login --profile cubikal --region ap-south-1`, then
   `bash infra/preflight.sh`. I prepare each `node infra/aws.mjs …` dry run; you approve each `--apply`
   (budget, storage, email, instance). Request SES production access before inviting testers outside the
   SES sandbox.
3. **Cloudflare**: DKIM records for SES, proxied A record for staging, origin certificate, Authenticated Origin
   Pulls, Cloudflare Access for invited testers (AWS.md step 5).
4. **Google Cloud**: a dedicated project, Gmail API enabled, Auth Platform branding with the home page,
   `/privacy` and `/terms` URLs, audience External in Testing with the testers' addresses, a Web OAuth client with
   the redirect `https://<staging host>/api/gmail/callback`. Put the ID and secret in `.env.staging` on the host.
5. **Deploy staging** with Docker on a build machine (this Mac has no Docker), then run the staging acceptance list
   in AWS.md, including a restore drill.
6. **Invite** the first testers, watch `/api/health`, the worker and backup health, then repeat for production.
