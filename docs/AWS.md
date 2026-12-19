# Kubicle private beta operations

## Give a local agent temporary access

Use a separate named AWS profile and a non-root identity. On macOS, update using the [AWS CLI installer](https://awscli.amazonaws.com/AWSCLIV2.pkg). Browser login needs CLI 2.32.0 or later. In the AWS console open IAM, select the intended non-root user or role, choose Add permissions and attach SignInLocalDevelopmentAccess. Grant the project operations below through a separate policy. For an IAM Identity Center workforce account use the organization's permission set and `aws configure sso --profile cubikal` followed by `aws sso login --profile cubikal`.

```sh
aws --version
aws login --profile cubikal --region ap-south-1
export AWS_PROFILE=cubikal
aws sts get-caller-identity --profile cubikal
```

Select the correct browser account and complete MFA yourself. Compare the returned account with the console. Enter the expected 12-digit account ID independently in CUBIKAL_ACCOUNT. Then run `bash infra/preflight.sh`. This reads the caller, Mumbai plans, images, zones and SES status. Agents running as this OS user can invoke AWS CLI with the profile while its session is valid. A remote agent cannot inherit this login. Sign out with `aws logout --profile cubikal`. Never paste access keys, passwords or verification codes into chat. Do not use the default fleet profile.

### Permissions

- Read-only preflight needs lightsail:GetBundles, GetBlueprints, GetRegions and ses:GetAccount. Restrict regional operations to ap-south-1.
- The staging instance helper uses lightsail:CreateInstances, TagResource, GetInstanceState, PutInstancePublicPorts, AllocateStaticIp, AttachStaticIp and GetStaticIp. Limit writes to the Kubicle instance and static IP, using the Project and Stage tags where supported. Have an administrator create the Lightsail service-linked role on first use if necessary. No administrator policy is required by the application.
- The storage helper needs s3:CreateBucket, PutBucketPublicAccessBlock, GetBucketPublicAccessBlock, PutEncryptionConfiguration, PutBucketPolicy, PutLifecycleConfiguration and PutBucketOwnershipControls on the two approved bucket ARNs only. Domain setup uses ses:CreateEmailIdentity and ses:GetEmailIdentity on the verified sending domain. Budget creation and readback need budgets:ModifyBudget and budgets:ViewBudget for the named budget. Keep IAM policy changes with the account administrator.
- `node infra/aws.mjs policy` prints separate runtime policies for application and backup. Use temporary credentials when the host has a refreshable provider. The supplied Lightsail configuration uses two scoped, rotated programmatic credentials. Only the application and purge worker use the application credential. The backup credential cannot delete objects. Store credentials only in protected host settings. Never copy an operator profile to the server.

## Configuration and release

The helper prints requests unless explicitly given `--apply`. Applying a resource command can incur charges. Obtain approval before creating resources. The instance command is restricted to staging. Supply real values, keeping production separate. The sample environment files contain no provider credentials.

1. Choose a verified sender domain, a staging hostname, and globally unique, lowercase bucket names beginning with cubikal-. Set AWS_PROFILE, CUBIKAL_ACCOUNT, CUBIKAL_ENV=staging, SES_DOMAIN, DOCUMENT_BUCKET and BACKUP_BUCKET in the operator shell. Set BUDGET_USD and BUDGET_EMAIL after confirming them with the owner. Run `node infra/aws.mjs budget` to inspect the request. The budget measures **account-wide monthly spend** with email thresholds at 80% and 100%. On a shared account, confirm the scope first. It does not stop spending. After approval run `node infra/aws.mjs budget --apply` and verify the subscribers under Billing → Budgets.
2. Inspect `node infra/aws.mjs storage` and `node infra/aws.mjs email`. After approval, append `--apply` once to each. These commands create new resources. Do not rerun them against existing buckets. If interrupted, inspect the partial state and apply only missing settings. Verify public access block, bucket-owner enforcement, TLS-only policy, SSE-S3 and lifecycle rules. Keep document bucket versioning off for immediate current-object deletion. The backup bucket is separate. Both are private.
3. Publish all three DKIM CNAME records printed by the SES helper in Cloudflare as DNS-only records. Confirm the identity with `aws sesv2 get-email-identity --region ap-south-1 --email-identity "$SES_DOMAIN"`. Check `aws sesv2 get-account --region ap-south-1`. Use verified test recipients in the sandbox. For public recipients, request production access in the Mumbai SES console, select transactional email and give the real website and bounce handling process. Configure a monitored return address and account suppression. Set SES_FROM to an address at the verified domain. Messages are limited to verification, recovery and account notices. The codes expire after ten minutes. Links open APP_ORIGIN/auth/confirm or APP_ORIGIN/auth/recovery and never contain the code.
4. Use `bash infra/preflight.sh` to choose an active Linux dual-stack bundle, OS image and availability zone. Export BUNDLE_ID, BLUEPRINT_ID, AVAILABILITY_ZONE, KEY_PAIR and SSH_CIDR. Use a real Lightsail SSH key name and a trusted single IPv4 address with /32 suffix. Inspect `node infra/aws.mjs instance`. After explicit spending approval use `node infra/aws.mjs instance --apply`. Confirm only the restricted SSH rule and HTTPS remain and the static IP is attached. The database and application have no published ports. Patch the host and install [Docker Engine with the Compose plugin](https://docs.docker.com/engine/install/ubuntu/).
5. Add a proxied Cloudflare A record for the staging hostname using the attached static IPv4 address. Use Full (strict), Always Use HTTPS and Authenticated Origin Pulls. Put the hostname's Origin CA certificate and key in infra/private/origin.pem and infra/private/origin.key. Add the [Cloudflare origin pull CA](https://developers.cloudflare.com/ssl/origin-configuration/authenticated-origin-pull/) as infra/private/cloudflare-origin-pull-ca.pem. Use a private directory, mode 700, and key mode 600. The server accepts TLS from Cloudflare with the client certificate. Restrict staging to invited testers with Cloudflare Access or an IP rule. Bypass cache on /api/* and /auth/* and cache only immutable Next.js assets. Set an edge rate limit on account traffic where available. Confirm direct connections to the IP fail without a client certificate.
6. Transfer the clean source archive over SSH. On the host run `sh infra/secrets.sh staging` once. This creates .env.staging with random database passwords and the signing secret. Fill in the remaining values from the approved account in a private editor. APP_HOST contains just the hostname. APP_ORIGIN is its exact HTTPS origin with no trailing slash. Use separate settings, certificates, SMTP identity if needed, buckets and volumes for production. Never place real production settings in a local development checkout. Provide a private HTTPS CUBIKAL_ALERT_URL to receive redacted error notifications, or monitor structured stderr externally.
7. Prefer building on a separate machine matching the target CPU architecture. This avoids compiling Next.js on the 2 GB host. The commands below also work on a sufficiently provisioned build host. Only copy the image archives and release files to the server. Keep production and staging on separate hosts.

```sh
docker build -t cubikal-web:local .
docker build -f backup/Dockerfile -t cubikal-backup:local .
docker save cubikal-web:local cubikal-backup:local | gzip > /tmp/cubikal-images.tar.gz
# On the target host after a private transfer
docker load -i /tmp/cubikal-images.tar.gz
docker compose --env-file .env.staging config --quiet
docker compose --env-file .env.staging up -d --no-build
docker compose --env-file .env.staging ps -a
docker compose --env-file .env.staging logs --tail 50 migrate web worker backup
```

The migration process must exit successfully. An initial first backup should run promptly. Verify /api/health over the approved HTTPS origin. Configure external uptime monitoring for that endpoint and check backup and worker health separately. Review backup failures, repeated 5xx events, free disk and memory pressure. Release only after the staging acceptance tests below. Do not automatically promote to production.

## Migration, rollback and recovery

The hosted migration runner serializes changes with a PostgreSQL advisory lock, checks hashes and commits each file with its journal entry. Existing migrations are immutable. Back up and rehearse schema upgrades first. Keep the previous image available. For a compatible rollback, redeploy that image against the expanded schema. For incompatible recovery, restore to an empty cluster and verify it before cutting over. Never run docker compose down with the volume removal flag on a live system.

**Existing local accounts** remain in .cubikal. Stop the development process and make a private copy. For an authorized transfer only, mount that offline copy on a trusted machine with Node and dependencies. Use an empty, migrated target with the web and worker processes stopped. Set PGHOST, PGDATABASE=cubikal, PGUSER and the migration owner's private credentials. Connect through a private Docker network or Unix socket. Run `node scripts/import-local.mjs /absolute/path/to/offline-copy`. Import checks table counts, keeps UUIDs, revision, history and dates, and fails closed if the destination has accounts or source documents need independent transfer. No password hashes, session tokens or recovery codes are copied. Users reclaim their accounts via Forgot password at their existing verified inboxes. Confirm deliverability before cutover. Keep the old database offline until reconciliation. A local test address without a real inbox remains usable locally.

**Backups** run daily in UTC. The backup process compresses a PostgreSQL custom-format dump, checks its table of contents, uploads with SSE-S3, downloads it, checks SHA-256 and reads the full archive. A first-run and weekly restore uses a new local cluster with networking disabled. Failure logs and an unhealthy container flag persist until success. Retries occur every 30 minutes. Daily objects expire after 30 days. Export objects expire after one day. Lifecycle deletion is asynchronous. A daily schedule can lose up to one day of database changes. Store operator secrets and certificate recovery material separately in a password manager.

**Restoration** requires an isolated, empty PostgreSQL 17 cluster, Linux PostgreSQL client tools, Python 3, AWS CLI, and a recovery profile with read access to daily dumps and list access to the document bucket. Set AWS_PROFILE, PGHOST, PGUSER=postgres, PGDATABASE=cubikal, BACKUP_BUCKET and DOCUMENT_BUCKET and supply authentication privately. Select the most recent verified key from the backup logs. Run `bash backup/restore.sh "$KEY"`. It checks the downloaded digest, recreates roles, restores with errors fatal, clears old sessions and verification challenges, then reapplies hashed deletion markers retained for 35 days. Leave the system offline if any step fails. Reconcile deleted or changed files with S3, check account and application counts and history, run the migration service to set fresh role secrets, and retest isolation. Do not restore backups older than the marker window. Never reinstate a deleted account from a snapshot. Take a short-lived Lightsail snapshot before risky host maintenance, then remove it after verification. Snapshots contain secrets and require tightly restricted access.

**Worker** polls every five seconds. Jobs are deduplicated by type and target, leased with SKIP LOCKED, and fenced by a UUID. The delivery event and completion commit together. Five failed attempts move the job to failed. Inspect ops.jobs by kind, state, attempts and updated_at. Resolve the underlying issue before resetting a specific failed row to queued with attempts zero, lease null and run_at now(). Avoid publishing identifiers in logs.

## Staging acceptance

Create two disposable users with verified test addresses. Verify sign-in, recovery from the email link, logout, expiration, wrong-password rejection and session revocation. Create and edit an application, change stage, schedule a reminder, restart the web and worker services and confirm one due event. Review the workspace on a second device. Try a PDF upload, another version, an export, direct cross-user identifiers and anonymous S3 access. Confirm signed links expire and deletion removes files and rows while preserving the other user. Check the daily backup from S3 with an isolated restore and compare actual row counts. Confirm a stopped worker and a backup failure are detected. The local simulation cannot certify any of these provider-side checks.

## Mumbai beta cost estimate

The 2 GB, two-vCPU, 60 GB Linux plan with public IPv4 is the initial candidate. The local standalone Next process sampled up to 121 MiB RSS during a small browser journey. This is not a load benchmark. The main container caps total about 1.56 GiB including backup and proxy. Build elsewhere and stagger backup drills. Move to 4 GB if real memory pressure, queue lag or database latency persists. Keep at least 25% of disk free. Mumbai has half the standard transfer allowance. The next boundaries are PostgreSQL, the worker handler interface, the storage adapter and the server identity interface.

| Cost item | Monthly USD |
| --- | ---: |
| One 2 GB Lightsail public IPv4 host | 12.00 |
| Cloudflare Free, existing domain | 0 incremental |
| 8 GB average S3 Standard at $0.025 | 0.20 |
| 2,000 PUT/LIST and 10,000 GET requests | 0.014 |
| 500 SES outbound emails without attachments | 0.05 |
| Estimated total before tax and overages | 12.26 |
| Optional 10 GB-month of billable snapshot storage | 0.50 |

A second always-on environment adds another host charge. Domain registration and renewal depend on the chosen TLD and registrar. Excludes usage above bundled transfer, taxes, paid add-ons and free-tier credits. The next 4 GB bundle is $24 per month. Check active rates in the intended account before provisioning. Sources checked 18 December 2026 include [Lightsail](https://aws.amazon.com/lightsail/pricing/), [Mumbai S3 offer data](https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AmazonS3/current/ap-south-1/index.json), [SES](https://aws.amazon.com/ses/pricing/), [Cloudflare](https://www.cloudflare.com/plans/free/) and [AWS CLI login](https://docs.aws.amazon.com/cli/latest/userguide/cli-configure-sign-in.html).
