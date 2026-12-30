# Cron & Automation

Mitch-Risk handles scheduled maintenance automatically. By default the application runs its own scheduler - every five minutes it checks for due reminders, escalations, expiry notices, pending scoring recalculation retries, scheduled board pack delivery, stored legacy recurring schedules, log pruning, and orphaned file cleanup. No external cron job, Azure Function, or other scheduler is needed.

## Built-in scheduler (default)

The scheduler starts with the application unless the instance sets `SCHEDULER_ENABLED=false`. You can verify its status under **Admin → Health** (the Scheduler card and the Scheduled jobs card) or **Admin → Scheduling**, which shows the scheduler health badge and when jobs last ran beside the card title. To turn it off, untick **Built-in scheduler** on the Scheduling page and save - the change takes effect within five minutes, no restart required.

## External scheduling (optional)

If you prefer to drive scheduling yourself (for example from a system crontab or an orchestrator), disable the built-in scheduler in Admin → Scheduling and call the secured endpoint on your own cadence:

```bash
# Every 5 minutes
*/5 * * * * curl -H "X-Cron-Secret: $CRON_SECRET" https://risk.example.com/api/cron/run
```

**CRON_SECRET** is required in production - the app refuses to start without it. The endpoint is `GET` and returns 401 if the secret doesn't match (constant-time comparison), 429 if the client IP exceeds the fixed 10/min secret-attempt guard, or 409 if another run is still in progress.

## Multi-instance deployments

A database-backed scheduler lease allows only one run to execute at a time across processes, bundles, instances, and the external trigger under normal operation; the lease is renewed while a run is active and expires after a crash so the next tick can take over. If a renewal confirms the lease was lost, or the lease deadline passes before the run completes, the running scheduler stops starting remaining side-effecting jobs and skips updating `cron.lastRun`. Lease timestamps use the application clock, so clock skew or a stall longer than the lease TTL can allow a second run to begin before the old one notices; per-window dedupe keys and atomic claims reduce duplicate sends, and hosts should keep their clocks synchronized (for example with NTP). Repeated ticks remain idempotent. If you prefer a single source of scheduling, set `SCHEDULER_ENABLED=false` on independently configured instances that should not run the internal scheduler (or set it to `false` everywhere and use external scheduling). Note that replicas of one scaled container/Compose service share their environment variables, so isolating the scheduler requires separate independently configured deployments or a separate scheduling deployment backed by the same database.

## Jobs (run in order)

The scheduler first dispatches `ASSESSMENT_OVERDUE` webhooks for assessments at or past the escalation threshold, then runs the jobs below. `CERTIFICATION_EXPIRING` webhooks are dispatched within the expiry-notice job; both webhook types run independently of SMTP configuration or email delivery.

| # | Job | Description |
|---|---|---|
| 1 | **Reminders** | Emails vendors when assessment is due in N days. Default offsets: 7 and 1 day before due. Configurable under Admin → Scheduling |
| 2 | **Escalations** | Emails reviewer when assessment is overdue at or past the threshold. Default: 3 days past due. Configurable under Admin → Scheduling |
| 3 | **Expiry notices** | Dispatches certification-expiring webhooks, and emails risk owner when certification or contract is expiring. 30-day and 7-day windows (webhooks are independent of SMTP) |
| 4 | **Pending scoring recalculation** | When risk weights were saved but rescoring existing assessments failed, or after upgrading with existing scored assessments that need the hidden-question backfill, retries with the current weights and clears the pending flag on success. Also available from the warning banner on Admin → Scoring and Admin → Health |
| 5 | **Scheduled board pack** | Emails the full portfolio PDF report to configured recipients on the weekly/monthly UTC schedule configured under Admin → Scheduling. One send per scheduled day; requires SMTP |
| 6 | **Recurring assessments (legacy)** | Existing stored recurrence schedules (`nextRunAt` due, non-draft with a template) are claimed atomically, cloned with a due date from `defaultDueInDays`, sent, and advanced in UTC with month-end clamping. Recurrence is not configurable from the UI/API in this release |
| 7 | **Audit log pruning** | Deletes audit entries older than retention period (configurable) |
| 8 | **Email log pruning** | Deletes notification logs older than retention period (default: 14 days) |
| 9 | **Webhook trigger pruning** | Deletes webhook dedupe trigger rows older than 90 days, retaining active overdue-assessment claims to prevent repeat dispatches |
| 10 | **Orphaned file sweep** | Deletes stored files not referenced by any evidence, attachment, brand logo, Trust Center badge image, or Trust Center subprocessor logo record. Grace period: files newer than 1 hour are preserved (safe for in-flight uploads) |
| 11 | **Update check** | Once per day, fetches the latest stable GitHub release when automatic checks are enabled. The result is cached in `updates.*`; it never downloads or installs anything |

A failure in one job (for example, a storage outage during the orphaned file sweep) is logged without aborting the remaining jobs. The per-job failure summary includes thrown errors and counted per-item failures (failed reminder, escalation, expiry, board-pack, or recurring emails; recurring creation errors; webhook dispatch and delivery errors; orphan-file deletion errors; and update-check fetch errors). It is returned in the cron endpoint's `failures` array and persisted with the run, so the scheduled-run timestamp is recorded and Admin Health lists the failed job names/messages and marks the scheduler unhealthy when the run completes normally and the database is reachable (runs aborted for lease loss or expiry skip the timestamp/failure update).

## Idempotency

All notification jobs (reminders, escalations, expiry notices, scheduled board pack) check for existing logs before re-sending. Reminder and expiry logs reserve their dedupe marker before SMTP; board packs likewise reserve delivery before SMTP, so a failed post-send log update does not cause duplicate delivery on the next tick. Reminder dedupe is per configured offset; escalations record one attempt per assessment/reviewer (a failed escalation is not retried every tick and can be retried manually from Email tracking). The board pack retries only recipients not yet delivered on the scheduled UTC day. The pending scoring rescore retry uses the current saved weights and skips scoring if weights change mid-run, leaving the pending flag set so the next tick retries with the new values. A job can run multiple times without duplicate emails.

## Log retention

| Log type | Default retention | Config location |
|---|---|---|
| Email logs | 14 days | Admin → Email tracking |
| Audit logs | Configurable | Admin → Audit log |

## Rate limit configuration

Abuse-protection limits are configured across three Admin pages:

- **Admin → Rate limits**: portal page loads, uploads, submissions, comments and password attempts, password resets, and break-glass attempts
- **Admin → Sign-in**: login rate limit and auto-logout (session timeout)
- **Admin → API**: each key's creation-time rate limit; the built-in default is 30/min

| Limit | Default | Location / bucket |
|---|---|---|
| Login attempts | 10/min | Admin → Sign-in; per IP on the credentials callback |
| Portal page loads | 30/min | Admin → Rate limits; per visitor, prevents token scraping |
| Portal evidence files | 240/min | Dedicated per-IP bucket for downloaded/previewed evidence files, separate from page loads; returns 429 with Retry-After |
| Portal uploads | 10/min | Admin → Rate limits; per visitor and per assessment after link authorization |
| Brand logo | 120/min | Fixed per-IP bucket for public brand logo requests; independent of portal page-load settings |
| Portal submissions | 5/min | Admin → Rate limits; per link (assessment ID), prevents rapid resubmission |
| Portal comments | 10/min | Admin → Rate limits; per link (assessment ID), limits vendor comments |
| Portal password attempts | 5/min | Admin → Rate limits; per client IP and per client IP + link, plus a 10× assessment-wide ceiling for distributed attempts |
| Password resets | 1/min | Admin → Rate limits; per email + IP and per target email across IPs (plus a fixed 10/min per IP guard) |
| Reset link validation | 30/min | Fixed per-IP guard plus 10/min per token hash on `validateResetPasswordTokenAction` |
| Reset submissions | 10/min | Fixed per-IP guard plus 5/min per token hash on `resetPasswordAction` |
| Break-glass attempts | 10/min | Admin → Rate limits; per IP |
| API key rate limit | 30/min default | Admin → API; per key prefix (key-specific limit set at creation), with failed authentication attempts limited separately per IP and per IP+prefix |
| API session rate limit | 30/min default | Per authenticated browser user for API routes (binary media downloads exempt); PDF report endpoints also enforce 10/min per user or key |
| Auto-logout (session timeout) | 30 min | Admin → Sign-in; client-side countdown plus server-side `lastActiveAt` enforcement |

The rate limiter is **in-memory per process** — sufficient for single-container deployment. For horizontal scaling, a Redis-backed limiter would be needed (not currently implemented).
