# Configuration Overview

All operational settings in Mitch‑Risk are managed through the in-app **Admin** area (the gear icon in the header). There are no YAML config files, no environment variables to tweak after deployment, and no manual database edits required. Every option is configurable via the UI by users with the relevant admin permission.

The Admin area is organised into seven groups and fifteen sections. Opening Admin lands on the **Admin home** (`/admin`): a searchable directory of every section your role can open, with status hints, a setup checklist, a health summary, and recent admin activity. Each section lives on its own page, and the sidebar shows only the sections your role can access:

- **Workspace** — General, Appearance
- **Email** — Email (SMTP + templates), Email tracking
- **Assessments** — Scoring, Scheduling
- **Files** — Storage (backend + upload constraints)
- **Access & security** — Users, Roles, Sign-in (SSO + sessions), Rate limits
- **Integrations** — API, Webhooks
- **Platform** — Audit log, Health

---

## Trust Center

Configure and enable the public trust center page at `/trust` — see the [Trust Center guide](/user-guides/trust-center). Content and settings are managed together under **Manage → Trust Center** (Content and Settings tabs).

| Setting | Description |
|---------|-------------|
| **Enable the trust center** | Master switch — while off, `/trust` shows a not-found message |
| **Intro (markdown)** | Short paragraph under the organisation name on the public page |
| **Contact email** | Shown at the foot of the public page; falls back to the support email |
| **Link in invite emails** | Adds a trust-center footer to vendor invite emails at send time |
| **Page loads / downloads per min** | Per-IP rate limits for the public page and document downloads; badge images and subprocessor logos use separate dedicated per-IP buckets (120/min each), while authenticated manager previews use a separate 240/min preview bucket. Public and preview images are `private, no-store` and load lazily |

---

## General

Configure your organisation's identity. The form sits beside a live workspace preview (logo, organisation name, support email, default language) and quick links to Appearance and, when your role allows, Email and the Trust Center.

| Setting | Description |
|---------|-------------|
| **Organisation name** | Displayed in the sidebar, login screen, email signatures, PDF reports, and browser tab titles |
| **Support email** | Fallback contact email on the public Trust Center when its Contact email is blank |

---

## Appearance

Customise the platform's visual identity to match your brand.

| Setting | Description |
|---------|-------------|
| **Primary colour** | Used for buttons, links, active navigation, and focus rings |
| **Secondary colour** | Used for secondary buttons, badges/pills, and neutral secondary surfaces (light mode only) |
| **Logo** | Upload a custom logo (PNG, JPG, GIF, or WEBP). Displayed in the sidebar and on the login screen. SVG is not accepted for security reasons |
| **Border radius** | Controls the roundness of cards, buttons, and inputs (0–16px) |
| **Page width** | `Constrained` (72rem), `Wide` (96rem), or `Full` (stretches to browser width) |

The page includes a live light/dark brand preview, a WCAG contrast check for the current colours, page-width rule summaries, and a confirmed **Reset to defaults** action in the header.

RAG colours are fixed semantic tokens and are not configurable. Risk and severity badges use
Critical red, High orange, Medium blue, and Low neutral (Low bars and accents use green); scores use
green/orange/red with thresholds in Scoring.

See [Appearance](./appearance) for full details.

---

## Email

Configure SMTP delivery and customise all email templates. Requires **Security: manage** permission.

| Section | Description |
|---------|-------------|
| **Email** | SMTP host, port, username, password, sender details (from name and address), delivery status, test delivery, and links to email templates and tracking |
| **Templates** | 8 template types grouped by Assessments and Notifications, with customisable subjects and Markdown bodies, per-template token insertion, live sample preview, rendered HTML preview, sample sends, and per-template reset. Supports `{{tokens}}` |

See [Email Configuration](./email) for template token reference and SMTP setup.

---

## Email Tracking

A read-only log of every email sent by the platform. Filter by status (SENT/FAILED/RETRYING), type (invite/reminder/escalation/etc.), recipient, or date range. Click **Clear** to reset all active filters. Failed or stale retrying sends can be retried for test, invite, reminder, escalation, submission, and clarification emails; password-protected invites (`INVITE-PASSWORD`), single-use reset links (`RESET`), and expiry notices (`EXPIRY`) are not retryable here, and scheduled board pack deliveries are retried automatically. The **email log retention** policy (how long send records are kept, 0-3650 days; 0 keeps records indefinitely) is configured on this page. Requires **Settings: manage** permission.

---

## Scoring

Configure how vendor responses are scored and how findings are generated.

| Setting | Description |
|---------|-------------|
| **Risk weights** | Point values for CRITICAL, HIGH, MEDIUM, and LOW question weights |
| **RAG thresholds** | Score boundaries for amber (must be lower than green) and green (at or above), with a live preview of the resulting red/amber/green bands |

Changes to weights and thresholds apply immediately to existing scores. If rescoring existing assessments fails, the new weights are kept, a pending-recalculation banner appears on Admin → Scoring and Admin → Health with a retry button, and the scheduler also retries automatically every five minutes. Responses to questions hidden by conditional logic are excluded from scores, compliance aggregates, and `OPEN` auto-findings; upgrading an instance with existing scored assessments marks a one-time recalculation pending so stored results are backfilled. Closed auto-findings on responses that become hidden remain as historical records. "Not Applicable" answers are always excluded from scoring; there is no toggle.

See [Scoring Configuration](./scoring) for examples and formula details.

---

## Scheduling

Configure assessment deadlines, reminders, escalation behaviour, and the scheduled portfolio board pack. The card is split into **Assessment cadence** (reminders, escalation, default due date, and the built-in scheduler toggle) and **Portfolio board pack** (recipients, frequency, send day, and delivery status). The card header shows whether the scheduler is healthy and when it last ran.

| Setting | Default | Description |
|---------|---------|-------------|
| **Default due in days** | 21 | Default deadline for new assessments (prefilled on new, bulk-send, and self-assessment forms and applied to recurring clones; can be overridden per assessment) |
| **Reminder offsets** | 7, 1 | Days before the due date to send automatic reminder emails. Add multiple values (e.g. `7, 3, 1`) |
| **Escalation after days** | 3 | Days past the due date when an escalation email is sent to the assessment's assigned reviewer (due exactly 3 days ago escalates on that day) |
| **Scheduled board pack** | Disabled | Emails the full portfolio PDF as an attachment to configured recipients weekly or monthly (UTC). Requires SMTP |
| **Built-in scheduler** | Enabled | Runs reminders, escalations, expiry notices, pending scoring recalculation retries, board pack delivery, stored legacy recurring schedules, pruning, and orphan cleanup every five minutes. In multi-instance deployments, set `SCHEDULER_ENABLED=false` on instances that should not run the internal timer |

---

## Storage

Configure where evidence files and attachments are stored, and what vendors can upload.

| Setting | Description |
|---------|-------------|
| **Provider** | Local disk (default), AWS S3, or Azure Blob Storage selected from provider cards; provider-specific fields appear only for the selected provider and hidden settings are preserved |
| **S3 settings** | Bucket name, region, access key ID, and secret access key |
| **Azure settings** | Connection string and container name |
| **Test connection** | Writes, reads, and deletes a small managed probe file using the saved configuration (save changes first); the latest result and time appear in the Storage status rail |
| **Storage status** | Right-rail summary of current provider, last connection test result, local path note, orphan-sweep behaviour, and the provider-migration warning |
| **Max upload size** | Maximum allowed file upload size (default 20 MB, maximum 100 MB) |
| **Allowed extensions** | File extensions permitted for evidence upload (default pdf, png, jpg, jpeg, docx, xlsx). Selected with checkboxes; select at least one for portal uploads (an empty selection is rejected). Portal `FILE_UPLOAD` questions support multiple files per question, capped at 10 files |

See [Cloud Storage](../deployment/cloud-storage) for detailed setup instructions per provider.

---

## Sign-in

Configure how staff authenticate and how long they stay signed in. Requires **Security: manage** permission.

| Setting | Description |
|---------|-------------|
| **Provider toggles** | Enable/disable Microsoft Entra ID, Google Workspace, and Custom OIDC independently; credential fields appear when the provider is enabled and saved values are preserved while disabled |
| **Client credentials** | Client ID and secret for each provider (secrets encrypted at rest) |
| **Default role for new SSO users** | Role assigned to users created on first SSO sign-in; required before an unknown user can be provisioned |
| **Restrict to domain** | Restrict SSO to a specific email domain (e.g. `@company.com`); required for Entra ID and before unknown users can be provisioned |
| **Disable email/password sign-in (SSO only)** | Hide the email/password login form and reject local password sign-in; requires at least one complete SSO provider and stays fail-closed if SSO later breaks |
| **Break-glass URL** | Generate a 24-hour, single-use emergency login URL (previous URL revoked on regenerate) |
| **Login rate limit** | Maximum login attempts per IP per minute (default 10/min) |
| **Auto-logout (minutes)** | Inactivity timer before auto-sign-out (default 30, 0 = disabled, minimum 5 when enabled). Enforced by a client-side countdown and database-checked `lastActiveAt` on every request; password change/disable/delete also revoke sessions via `sessionVersion` |

See [SSO Configuration](./sso) for per-provider setup guides.

---

## Rate limits

Abuse protection for the public vendor portal and account recovery.

| Setting | Default | Description |
|---------|---------|-------------|
| **Portal page loads** | 30/min | Maximum portal questionnaire page loads per IP per minute; submitted portal evidence files use a separate dedicated 240/min per-IP bucket |
| **Portal uploads** | 10/min | Maximum file uploads per IP and per assessment (after link authorization) per minute on the portal; evidence removal uses the same per-link limit |
| **Portal submissions** | 5/min | Maximum questionnaire submissions per assessment/link per minute, with a 10× pre-auth IP guard before token lookup |
| **Portal comments** | 10/min | Maximum comments a vendor can post per link per minute, with a 10× pre-auth IP guard before token lookup |
| **Password attempts** | 5/min | Maximum portal password attempts per client IP and per client IP + link per minute; a shared assessment-wide ceiling of 10× the limit also bounds distributed attempts without allowing one IP to lock out other vendors |
| **Password resets** | 1/min | Maximum password reset requests per email + IP and per target email across IPs per minute (plus a fixed 10/min per-IP guard) |
| **Reset link validation** | 30/min | Fixed per-IP guard (plus 10/min per token hash) on reset-token validation |
| **Reset submissions** | 10/min | Fixed per-IP guard (plus 5/min per token hash) on new-password submissions |
| **Break-glass attempts** | 10/min | Maximum break-glass login attempts per IP per minute |

Public brand logo requests use a fixed dedicated 120/min per-IP limit, independent of these configurable settings.

---

## Users

Manage staff accounts. Create users with email, password (minimum 12 characters, maximum 72 UTF-8 bytes), and role assignment. Disable, enable, change roles, reset passwords, and delete users. Before deleting, a summary of affected relations (vendors, assessments, findings, API keys) is shown. Requires **Users: manage** permission.

---

## Roles

Manage custom roles. Three system roles are built in. Create custom roles with any combination of the 25 fine-grained `resource:action` permissions. Roles can be duplicated, edited, and deleted. Requires **Roles: manage** permission.

See [RBAC & Roles](../user-guides/rbac) for the permission catalog and default role definitions.

---

## API

Manage API keys for programmatic access.

| Feature | Description |
|---------|-------------|
| **Enable API** | Controls whether API-key authentication is enabled; authenticated browser-session API calls remain available |
| **Create key** | Generate API keys with optional expiry (30/90/180/365 days or permanent) |
| **IP allowlisting** | Restrict keys to specific IPv4/IPv6 addresses or CIDR ranges (comma- or newline-separated; validated on creation) |
| **Rate limit** | Optional positive per-key requests-per-minute override (blank uses the built-in default) |
| **Permission scoping** | Restrict keys to specific permission groups (e.g., read-only audit key) or select full access, which grants a snapshot of the creator's current permissions |
| **Revoke** | Instantly disable a key without deleting it |
| **Audit** | All key lifecycle events (`API_KEY_CREATED`, `API_KEY_REVOKED`, `API_KEY_ENABLED`, `API_KEY_DELETED`) are logged |

Keys can never carry permissions the creator does not hold; effective permissions are intersected with the creator's current role on each request. Disabling or deleting a user disables their keys, and keys with a disabled or missing creator are rejected. API authentication supports Bearer tokens and session cookies; API key requests are rate-limited per key prefix (the key's per-minute override, or the 30/min built-in default), and failed authentication attempts use separate per-IP, per-IP+prefix, and per-IP cached-prefix buckets, with cached valid prefixes bypassing the general per-IP precheck. Full interactive documentation is available at `/docs`.

---

## Audit log

A read-only, paginated log of all administrative actions. Filter by action type, user, or date range. Click **Clear** to reset all active filters. Export to CSV (all results or current page). 60 distinct action types are tracked including logins, user management, vendor CRUD, assessment lifecycle, template operations, frameworks, trust center content, webhooks, API keys, and settings changes. The **audit retention** policy (how long entries are kept, 0-3650 days; 0 keeps entries indefinitely) is configured on this page. Requires **Audit: view** permission.

---

## Webhooks

Configure outbound HTTP callbacks that fire when key events occur. Each endpoint gets a server-side signing secret used to sign Generic deliveries with HMAC-SHA256 (`X-MitchRisk-Signature`); you can supply a 32-256 character secret at creation or let the server generate one, and it is shown once at creation and not returned afterwards. Platform presets (Slack, Microsoft Teams, Discord) auto-format messages for direct delivery — no middleware needed.

| Feature | Description |
|---------|-------------|
| **URL** | The HTTPS endpoint that receives POST requests with JSON payloads |
| **Platform** | Preset message format: Generic (HTTP with HMAC), Slack (Block Kit), Microsoft Teams (Adaptive Card), or Discord (Embed) |
| **Events** | Assessment submitted, assessment overdue, finding created, finding resolved, certification expiring |
| **Enable/Disable** | Toggle endpoints on or off without deleting |
| **Secret** | Random 32-byte hex signing secret generated by default (or supplied at creation), shown once at creation, stored encrypted and not returned afterwards |

Requires **Webhooks: manage**, **Vendors: view**, and **Assessments: view** permissions (Admin has all three by default).

---

## Health

System diagnostics and scheduled-job status for operators. Four status cards summarize **Application** (version and commit), **Database** (connection and query latency), **Scheduler** (last-run age and enabled state), and **Updates** (release status and automatic checks), with an **Open scheduling** action in the page header. A **Scheduled jobs** card reports the built-in scheduler, the last scheduled run, and the scheduled portfolio board pack (frequency, send day, recipient count, and delivery status), with a **Configure** link to Scheduling. When a scoring recalculation is pending, a warning banner with a **Retry recalculation** action appears above the status cards. Isolated job failures from the latest run are listed in a warning callout (job name and error summary) and mark the scheduler unhealthy until a later run completes without failures. The **Updates** card shows the current and latest stable release, whether an update is available, a release-notes link, an automatic-checks badge, and a **Check now** button. Automatic checks can be disabled; when enabled they use the public GitHub release feed at most once a day and send no instance data. Requires **Settings: manage** permission.
