# Cron & Automation

Mitch-Risk handles scheduled maintenance automatically. By default the application runs its own scheduler - every five minutes it checks for due reminders, escalations, expiry notices, scheduled board pack delivery, stored legacy recurring schedules, log pruning, and orphaned file cleanup. No external cron job, Azure Function, or other scheduler is needed.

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

A database-backed scheduler lease ensures only one run executes at a time across processes, bundles, instances, and the external trigger; the lease is renewed while a run is active and expires after a crash so the next tick can take over. Repeated ticks remain idempotent. If you prefer a single source of scheduling, set `SCHEDULER_ENABLED=false` on independently configured instances that should not run the internal scheduler (or set it to `false` everywhere and use external scheduling). Note that replicas of one scaled container/Compose service share their environment variables, so isolating the scheduler requires separate independently configured deployments or a separate scheduling deployment backed by the same database.

## Jobs (run in order)

The scheduler first dispatches `ASSESSMENT_OVERDUE` webhooks for assessments at or past the escalation threshold, then runs the jobs below. `CERTIFICATION_EXPIRING` webhooks are dispatched within the expiry-notice job; both webhook types run independently of SMTP configuration or email delivery.

| # | Job | Description |
|---|---|---|
| 1 | **Reminders** | Emails vendors when assessment is due in N days. Default offsets: 7 and 1 day before due. Configurable under Admin → Scheduling |
| 2 | **Escalations** | Emails reviewer when assessment is overdue at or past the threshold. Default: 3 days past due. Configurable under Admin → Scheduling |
| 3 | **Expiry notices** | Dispatches certification-expiring webhooks, and emails risk owner when certification or contract is expiring. 30-day and 7-day windows (webhooks are independent of SMTP) |
| 4 | **Scheduled board pack** | Emails the full portfolio PDF report to configured recipients on the weekly/monthly UTC schedule configured under Admin → Scheduling. One send per scheduled day; requires SMTP |
| 5 | **Recurring assessments (legacy)** | Existing stored recurrence schedules (`nextRunAt` due, non-draft with a template) are claimed atomically, cloned with a due date from `defaultDueInDays`, sent, and advanced in UTC with month-end clamping. Recurrence is not configurable from the UI/API in this release |
| 6 | **Audit log pruning** | Deletes audit entries older than retention period (configurable) |
| 7 | **Email log pruning** | Deletes notification logs older than retention period (default: 14 days) |
| 8 | **Webhook trigger pruning** | Deletes webhook dedupe trigger rows older than 90 days, retaining active overdue-assessment claims to prevent repeat dispatches |
| 9 | **Orphaned file sweep** | Deletes stored files not referenced by any evidence, attachment, brand logo, Trust Center badge image, or Trust Center subprocessor logo record. Grace period: files newer than 1 hour are preserved (safe for in-flight uploads) |
| 10 | **Update check** | Once per day, fetches the latest stable GitHub release when automatic checks are enabled. The result is cached in `updates.*`; it never downloads or installs anything |

A failure in one job (for example, a storage outage during the orphaned file sweep) is logged without aborting the remaining jobs, and the scheduled-run timestamp is still recorded when the database is reachable.

## Idempotency

All notification jobs (reminders, escalations, expiry notices, scheduled board pack) check for existing logs before re-sending. Reminder dedupe is per configured offset; escalations record one attempt per assessment/reviewer (a failed escalation is not retried every tick and can be retried manually from Email tracking). The board pack retries only recipients not yet delivered on the scheduled UTC day. A job can run multiple times without duplicate emails.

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
| Portal uploads | 10/min | Admin → Rate limits; per visitor file upload limit |
| Portal submissions | 5/min | Admin → Rate limits; per link (assessment ID), prevents rapid resubmission |
| Portal comments | 10/min | Admin → Rate limits; per link (assessment ID), limits vendor comments |
| Portal password attempts | 5/min | Admin → Rate limits; per link and per client IP password attempt limits |
| Password resets | 1/min | Admin → Rate limits; per email + IP and per target email across IPs (plus a fixed 10/min per IP guard) |
| Break-glass attempts | 10/min | Admin → Rate limits; per IP |
| API key rate limit | 30/min default | Admin → API; per key ID (key-specific limit set at creation), with failed authentication attempts limited separately per IP |
| API session rate limit | 30/min default | Per authenticated browser user for API routes (binary media downloads exempt); PDF report endpoints also enforce 10/min per user or key |
| Auto-logout (session timeout) | 30 min | Admin → Sign-in; client-side countdown plus server-side `lastActiveAt` enforcement |

The rate limiter is **in-memory per process** — sufficient for single-container deployment. For horizontal scaling, a Redis-backed limiter would be needed (not currently implemented).
