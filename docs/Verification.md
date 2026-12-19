# Verification record

## Completed locally

- Production build, TypeScript, formatting and lint passed. npm audit reported no known vulnerabilities in runtime dependencies at the time of the check.
- 16 automated tests passed. The RLS test populates profiles plus all 11 workspace tables with actual rows and checks cross-owner reads, writes, deletes or grant denial. It checks composite ownership, immutable events, protected identity data and cascaded removal. The migration test preserves existing IDs, dates, revision and history and omits local credentials and sessions.
- Five HTTP workspace journeys passed, covering local recovery, profile, edits, reminders, archive and restore, application timeline, checklist, notes, drafts, company and saved job management, export, stale requests, isolation and deletion.
- The production server integration passed with real Better Auth, a PostgreSQL socket backed by PGlite, and AWS SDK requests to local HTTP doubles. It covered two users, two independent cookie jars, rejected identifiers, login limits, hashed code workflows, replay and expiration, password reset, owner-only upload and download, exports, a deletion failure and retry, server restart and an expired worker lease. It also tested recovery for an imported identity without a previous Better Auth password.
- A real pg_dump WebAssembly build produced a logical dump. A fresh embedded PostgreSQL database restored it and retained ownership, the interview stage and reminder event. The migration runner accepted the restored checksums. Worker retry, scoped roles and transaction context reset passed.
- Browser check against the standalone build at 1280 × 800 and 375 × 812. A disposable address received the confirmation code in a simulated inbox. The test created a profile and job, opened the job, moved Applied to Interview, scheduled an interview and checked the Home action after refresh, sign-out, login and an email-code password reset. The document and viewport widths matched on the checked screens. This used a browser viewport and independent HTTP sessions, not two physical devices.
- Docker Compose rendered successfully and passed service, health, credential separation and network assertions. Shell syntax and AWS CLI offline input checks passed. The local app answered its health check after migration.

## Still requires a real environment

The Mac restricted native PostgreSQL shared memory and standalone Playwright browser startup. The browser check ran in the in-app browser. Docker Engine was unavailable. Native PostgreSQL, container builds, scheduled S3 backup round-trips, the weekly native restore drill and the separate CI job have not been verified on a Docker host. Run the commands in README.md on the target architecture before inviting testers.

No live deployment, provider email, bucket, budget, public hostname or production release has been created. Provider IAM enforcement, Cloudflare TLS, real delivery, private S3 object access and performance on Lightsail require staging verification. No production user data was used for integration tests.
