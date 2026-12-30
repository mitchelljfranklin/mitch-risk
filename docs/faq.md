# FAQ

## What compliance frameworks are supported?

ISO 27001:2022 (93 Annex A controls), SOC 2 (51 Trust Services Criteria), NIST CSF 2.0 (129 subcategories), and Essential Eight (55 controls with maturity levels). All four ship as seed data with a complete, pre-built questionnaire each, and can be mapped to your own assessment questions.

## How do vendors access their questionnaire?

Vendors receive an email with a unique, secure portal link (`/portal/<token>`). No login or account is required. The token is 256-bit random, stored as a SHA-256 lookup hash plus an AES-256-GCM-encrypted copy for staff re-display, and expires after a configurable period (default 30 days).

## Can I add a password to the vendor portal?

Yes. Set an optional portal password when sending the assessment. Vendors must enter the password (included in the invite email) before accessing the questionnaire. Password attempts are rate-limited (5/min default).

## How is the scoring calculated?

Each question has a risk weight (Critical=10, High=6, Medium=3, Low=1). Compliant answers earn the full weight; non-compliant answers earn 0. The total score is `sum(weightedScores) / sum(maxScores)`, yielding a 0–1 ratio (displayed as 0–100%). Only auto-scorable question types (Yes/No, Multiple Choice, Numeric, Combo Box, Multi-Select, Rating, Checkbox) are included — free text and file uploads require manual review.

RAG thresholds: Green ≥85%, Amber 60–84%, Red <60%.

For a complete explanation — including inherent risk, residual risk, worked examples, findings reconciliation, and configurable parameters — see the [Scoring Methodology](./user-guides/scoring) guide.

## How do I set up SSO (Single Sign-On)?

SSO is configured in Admin → Sign-in. Microsoft Entra ID, Google, and generic OIDC providers are supported. See the [SSO Configuration](./configuration/sso) guide for per-provider setup instructions.

## How do I configure email?

Go to Admin → Email. Enter your SMTP server details (host, port, username, from address) and click **Save**. The SMTP password is encrypted at rest with AES-256-GCM. Enter a recipient under **Send test email to** and click **Send test** to verify delivery using the saved settings. Email templates can be customized with `{{tokens}}` for vendor name, assessment title, portal URL, due date, and other dynamic values.

## What happens to files when I delete a record?

Deleting a vendor or assessment deletes all associated evidence files and attachments from storage. Multiple evidence files can be attached to a `FILE_UPLOAD` question (up to 10 per question); removing one deletes that file, and removing the last file clears the answer. A cron job sweeps for orphaned files as a backstop. Files are deleted from the configured storage provider (local disk, S3, or Azure Blob).

## Are recurring assessments supported?

Recurring assessment schedules are not configurable from the UI or REST API in this release. Existing stored recurrence schedules with a next-review date still run automatically: the scheduler clones the assessment, sends a new invitation, and advances its next review date. Create a new assessment manually when no stored schedule exists.

## Do I need to set up a cron job?

No. The application runs its own scheduler by default — every five minutes it processes reminders, escalations, expiry notices, pending scoring recalculation retries, scheduled board packs, recurring assessments, webhook delivery/pruning, log pruning, and file cleanup on its own. Check **Admin → Health** (Scheduler card and Scheduled jobs) or **Admin → Scheduling** to see when jobs last ran. External scheduling via the `GET /api/cron/run` endpoint remains available if you prefer to drive it yourself.

## What do the scheduled jobs do?

The scheduler (built in by default, or the secured `GET /api/cron/run` endpoint) triggers:
- Assessment-overdue webhook delivery
- Vendor reminder emails (based on assessment due date and reminder offset)
- Escalation emails to reviewers for overdue assessments
- Certification-expiring webhook delivery and certification/contract expiry notifications (7 and 30 days)
- Pending scoring recalculation retries after a failed weight-change rescore
- Scheduled portfolio board pack delivery (weekly or monthly UTC, requires SMTP)
- Legacy recurring assessment creation
- Audit log pruning (based on retention setting)
- Email log pruning (default 14 days)
- Webhook trigger pruning
- Orphaned file sweep (files unreferenced for >1 hour)
- Daily GitHub release update check when automatic checks are enabled

## How do I back up?

Back up two things together:
1. **Database** — use `scripts/backup.sh` or `scripts/backup.ps1` with an explicit `PGPASSWORD` or `PGPASSFILE` (creates a timestamped `pg_dump` file atomically, verifies `pg_dump` succeeded, and auto-rotates the last 7).
2. **Files** — back up the `evidence_data` volume or cloud bucket (evidence, logos, attachments).

A database-only backup leaves files orphaned; a files-only backup loses the links. Always capture both.

## Can I load demo data?

Yes. Run the seed script: `npm run db:seed`. This creates the framework libraries, complete questionnaires (plus starter templates), and default settings. For full demo data with sample vendors, assessments, and findings, run:

```bash
npx tsx prisma/seed-demo.ts
``` The seed is idempotent — running it multiple times won't duplicate data.

## Can I extend or customize the platform?

The platform is open source. You can modify the code, add new framework libraries via CSV import, create custom roles with any permission combination, and swap the storage backend. The REST API integrates with external systems. The architecture is designed around a pluggable storage interface and configurable scoring engine. For extensions that would benefit the community, pull requests are welcome.

## Can I publish our own security posture to vendors?

Yes — the Trust Center is a public page at `/trust` where you share compliance badges, security documents, subprocessors and narrative sections. Manage content and settings under **Manage → Trust Center** (Content and Settings tabs), and optionally link it from vendor invite emails. See the [Trust Center guide](/user-guides/trust-center).
