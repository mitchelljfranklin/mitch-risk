# Mitch‑Risk

[![CI](https://img.shields.io/github/actions/workflow/status/mitchelljfranklin/mitch-risk/ci.yml?branch=master)](https://github.com/mitchelljfranklin/mitch-risk/actions)
[![License: AGPL v3](https://img.shields.io/badge/license-AGPL--3.0-brightgreen)](LICENSE)
[![Security Audited](https://img.shields.io/badge/security-audited-2563eb)](APPSECURITY.md)
[![GitHub stars](https://img.shields.io/github/stars/mitchelljfranklin/mitch-risk)](https://github.com/mitchelljfranklin/mitch-risk/stargazers)
[![Release](https://img.shields.io/github/v/release/mitchelljfranklin/mitch-risk)](https://github.com/mitchelljfranklin/mitch-risk/releases/latest)


> A white-label, lightweight, self-hosted third party vendor risk management solution. Free, open-source, deploy anywhere.

---

## Why Mitch‑Risk

The vendor risk management market is well-served by mature SaaS platforms — UpGuard, OneTrust, Vanta, and others offer deep feature sets, global threat intelligence, and enterprise compliance automation. These are excellent products built by talented teams.

But that value comes at a cost — the subscription, the onboarding overhead, the learning curve that assumes you already know what a SOC 2 Type II report looks like. For a small IT team managing an aged care provider, a not-for-profit, or a growing startup, that barrier is real.

Mitch‑Risk bridges that gap. It strips third party vendor risk management down to its essentials: build a questionnaire, send it, score the answers, track compliance over time. No AI risk scoring, no vendor universe crawling. Just the core workflow, done well, running in Docker Compose.

> **Security-hardened.**  Mitch-Risk undergoes continuous reviews and regular source and authenticated live penetration tests, the most recent of which took place in December 2026. All Critical and High findings from the latest scans have been remediated. Any unresolved Medium or Low items, or those accepted as risks, are documented in the [security report](APPSECURITY.md)

 > **How is Mitch-Risk Hardened?** As a solo developer, I leverage OWASP development standards and perform ongoing deep code reviews to ensure compliance and prevent any oversights. I also utilise GitHub’s security scanning and code verification to provide gate confirmation while changes are in flight. Furthermore, I use OWASP tools such as ZAP to perform penetration tests and have recently added Strix to my toolkit to counter the new wave of attacks driven by AI agents and bots.
---

## Quick Start

### Pre-built image (recommended)

```bash
curl -O https://raw.githubusercontent.com/mitchelljfranklin/mitch-risk/master/docker-compose.pull.yml
# Create a .env file with your secrets:
cat > .env << 'EOF'
POSTGRES_PASSWORD=<a-URL-safe-db-password-or-hex-from-openssl-rand>
AUTH_SECRET=<your-secret>
APP_ENCRYPTION_KEY=<your-key-min-32-chars>
CRON_SECRET=<your-secret>
APP_URL=http://localhost:3000
EOF

# Compose interpolates POSTGRES_PASSWORD into DATABASE_URL; use a URL-safe
# password (e.g. openssl rand -hex 32) or set DATABASE_URL explicitly with the
# password percent-encoded.

docker compose -f docker-compose.pull.yml up -d
# Open http://localhost:3000/setup to create your admin account
```

### Build from source

```bash
git clone https://github.com/mitchelljfranklin/mitch-risk.git
cd mitch-risk
cp .env.example .env
# Edit .env with your own POSTGRES_PASSWORD, AUTH_SECRET and APP_ENCRYPTION_KEY.
# CRON_SECRET is required - compose refuses to start without it.

docker compose up -d
# Open http://localhost:3000/setup to create your admin account
```

> The Compose stack requires `POSTGRES_PASSWORD`, `AUTH_SECRET`,
> `APP_ENCRYPTION_KEY`, and `CRON_SECRET` to be set in `.env`; it no longer ships
> default database or signing secrets. The app and database ports are bound to
> localhost only. Compose defaults `TRUSTED_PROXY_COUNT` to `1`; production
> requires `TRUSTED_PROXY_COUNT` > 0 or `CLIENT_IP_HEADER`.

---

## Features

### Questionnaires
- 12 question types: yes/no, multiple choice, checkbox grids, numeric ranges, free text, file uploads, and more
- WYSIWYG Markdown editor for question help text with live preview
- Conditional logic with match-all/match-any rule groups
- Publish, unpublish, version, and duplicate templates
- JSON import/export via step-by-step wizard for template portability
- Full out-of-the-box questionnaires for ISO 27001, SOC 2, NIST CSF, and Essential Eight — one auto-scored question per control

### Vendor Portal
- No-login secure links with 256-bit opaque tokens (SHA-256 lookup hash plus AES-256-GCM-encrypted re-display copy)
- Rich Markdown help text rendered for each question
- Optional password gate (bcrypt at 12 rounds)
- Auto-save with progress persistence and resume capability
- Expiry and revocation — revoke a link and it stops working immediately

### Vendors
- CSV bulk import/export with upsert support (include `id` or `externalid` to update existing vendors), plus a multi-section single-vendor CSV export (risk summary, assessments, certifications, responsibilities, framework coverage, findings)
- Optional **external ID** field to cross-reference vendors in other systems
- Portfolio summary cards on the Vendors list (total, assessed/never-assessed, average score with quarter delta, permission-gated open findings)
- Drag-and-drop file upload for attachments and certifications
- Vendor detail pages with KPI strip, risk profile band (inherent risk level, residual score and RAG band, trend, residual score history chart), two-column overview, certifications, and tabs: Overview, Compliance, Responsibilities, Findings, Assessments
- Side-by-side vendor comparison
- Bulk send assessments to multiple vendors via 3-step wizard

### Scoring & Compliance
- Weighted RAG scoring engine with configurable thresholds
- Maps answers to ISO 27001:2022 (93 controls), SOC 2 (51 TSC), NIST CSF 2.0 (129 subcategories), and Essential Eight (55 controls)
- Auto-generates findings from non-compliant answers
- Domain-level compliance heatmaps per vendor per framework
- Compliance radar chart per framework — risk-weighted domain compliance, current vs previous
- Framework compliance PDF reports for auditors (per-vendor radar/heatmap and portfolio-wide compliance and gaps)

### Review & Collaboration
- Approve or request clarification on each vendor answer
- Threaded internal comments with vendor visibility controls (vendor portal comments are per question)
- Collapsible review panel on assessment detail
- Send back to vendor workflow for corrections and resubmission

### Risk Register
- Cross-vendor view of all findings with severity-accented cards
- Inline finding status updates (Open, Remediated, Risk Accepted)
- Filter by severity, status, vendor, and responsibility status

### Self-Assessment
- Assess your own organization using built-in questionnaires
- One-click fixed-name "My Organization" internal vendor record with quick assessment creation
- Same question types and scoring engine — track your progress over time
- Results appear alongside vendor scores on the dashboard

### Dashboard & Reporting
- Operational dashboard with vendors monitored, open findings, assessments in flight, and average score cards
- Risk posture chart with a Score / Findings toggle and configurable green-threshold target line
- Recent assessments table, open findings by severity, upcoming reviews, coverage, and an assessment activity timeline
- Portfolio overview with summary stats, compact Needs attention Area / What / Count table with slide-over detail sheets, drilldown portfolio charts, coverage gaps, highest-risk vendors, top deficient controls, and certificates & contracts
- Sortable, filterable data tables across vendors, assessments, findings, and audit log
- PDF reports: assessment, audit evidence pack, vendor risk profile, portfolio, framework compliance and gaps, risk register, obligations, and assessment operations — all localized and permission-scoped
- Scheduled portfolio board pack delivery with the full portfolio PDF attached (Admin → Scheduling; weekly or monthly)
- CSV exports

### API
- REST v1 under `/api/v1/` — vendors, assessments, findings, frameworks, dashboard, audit
- Session cookie auth (web login) + API key auth (Bearer tokens) with per-key permission scoping
- IP allowlisting with IPv4/IPv6 CIDR support
- Configurable API key expiry (30/90/180/365 days or permanent)
- Interactive Swagger UI at `/docs`

### Webhooks
- Outbound event notifications for assessments submitted, findings changed, certifications expiring
- HMAC-SHA256 signed Generic payloads with per-endpoint server-side secrets (Slack, Teams, and Discord use platform URL auth)
- Configured in Admin → Webhooks (Admin by default; requires webhooks:manage plus vendor and assessment view permissions)
- 5 event types: ASSESSMENT_SUBMITTED, ASSESSMENT_OVERDUE, FINDING_CREATED, FINDING_RESOLVED, CERTIFICATION_EXPIRING

### Inherent Risk
- Pre-assessment risk level derived from vendor tier and data sensitivity
- Displayed in the vendor risk profile band alongside residual (post-assessment) score, RAG band, trend, and score history
- Contract value and geographic risk fields on vendor create/edit forms for reporting context

### Customer Responsibility Tracking
- Auto-generated checklists of your obligations when vendors hold SOC 2 or ISO 27001 certifications
- Track status (Pending / In Progress / Completed / Not Applicable) per control
- Assign items to team members, add notes, attach evidence files
- Dedicated Responsibilities tab with summary sidebar and progress bar
- Split compliance view — Vendor compliance + Your compliance side by side on the Compliance tab, with a link to Responsibilities
- Risk register integration — filter to see all responsibility actions across vendors
- Admin-controlled shared responsibility markers on framework controls
- CSV framework import supports `is_shared_responsibility` column
- SOC 2 ships with 13 controls pre-marked as shared responsibility

### Trust Center
- Public page at `/trust` — no login required, branded with your logo and colours, light/dark theme selector
- Compliance badges with uploaded images, verification links and expiry labels
- Security documents for public download (policies, reports, DPAs) with publish toggles
- Subprocessor table with logos (upload or fetch from a URL), purpose and data location
- Custom markdown sections for overviews, FAQs and disclosures
- Reorder every block from the manager; enable/disable gates the whole page behind a 404
- Optional trust-center footer on vendor invite emails

### Access Control
- 3 system roles (Admin, Reviewer, Viewer) + custom roles
- 25 granular `resource:action` permissions
- UI controls hidden (not greyed) — Viewer sees a clean read-only screen
- Sidebar navigation and admin sections permission-filtered

### Security
- bcryptjs at 12 rounds for passwords, API keys, and break-glass tokens
- AES-256-GCM encryption at rest for SMTP credentials, SSO/OIDC client secrets, cloud-storage access keys, and webhook signing secrets
- Nonce-based strict-dynamic Content Security Policy
- Server-enforced idle timeout with `users.lastActiveAt` and configurable timeout
- Non-root container (`USER node`) with resource limits (CPU/memory) in Docker Compose
- Break-glass emergency access with 24-hour expiry and single-use consumption
- Magic-byte file signature validation on uploads with drag-and-drop UX
- Rate limiting on login, portal, API, file uploads, and password reset
- Admin Health update notification from the public GitHub release feed (cached daily, opt-out)
- `AUTH_SECRET` minimum 32 characters enforced at boot

---

## Internationalization

Mitch‑Risk ships in **twelve languages**: English, Spanish, French, German, Portuguese (Brazil), Italian, Dutch, Japanese, Korean, Simplified Chinese, Arabic, and Hindi. The display language is a per-browser preference stored in the `NEXT_LOCALE` cookie — there are no `/[locale]/` URL segments. The non-English/Spanish catalogs are machine-assisted first-pass translations; native review is recommended before treating them as final copy.

- **Default:** the organisation default in **Admin → General → Default language** (English unless changed). New visitors get this language.
- **Users can switch:** logged-in user menu → **Language**, the selector on auth screens, the trust center header, and the vendor portal header.
- **Resolution order:** `NEXT_LOCALE` cookie → organisation default → browser `Accept-Language` → English. Regional tags are handled automatically (`es-MX` → `es`).
- **Translated:** all app screens, admin sections, dialogs, validation messages, public trust center, vendor portal, built-in email defaults, and PDF reports.
- **English by design:** the REST API, OpenAPI/Swagger content, and audit CSV exports. Custom email templates are sent exactly as written.
- **Emails** use the organisation default language; **PDFs** follow the request locale.
- **PDF fonts:** bundled Noto families cover Latin, Cyrillic, Arabic, Devanagari, Japanese, Korean, and Simplified Chinese. Arabic sets `dir="rtl"` at the root, in PDFs, and in outbound HTML email; RTL layout and complex-script shaping are best-effort and should be visually reviewed.

### Adding a language

1. Add the locale code and its display name in `lib/i18n/config.ts`.
2. Copy `messages/en.json` to `messages/<code>.json` and translate the values, keeping keys and ICU placeholders unchanged.
3. Register the catalog in `lib/i18n/messages.ts`.
4. Add the built-in email defaults in `lib/settings/email-template-defaults.ts`.
5. If the language uses a new script, add/select a Noto font in `lib/pdf/fonts.ts` and add the locale to `RTL_LOCALES` when needed.
6. Run `npm run precheck`, `npm test`, `npm run build`, and `npm run test:e2e`.

See the full [internationalization guide](docs/advanced/internationalization.md) for the detailed checklist, ICU rules, testing, fonts, RTL caveats, and the translation-toolkit workflow. The same page is published in the documentation site under **Advanced → Internationalization**.

---

## Framework Libraries

| Framework | Version | Controls |
|-----------|---------|----------|
| ISO 27001 | 2022 | 93 Annex A controls |
| SOC 2 | 2017 TSC (rev. 2022) | 51 Trust Services Criteria |
| NIST CSF | 2.0 | 129 subcategories across 6 functions |
| Essential Eight | 2024 | 55 controls across 8 strategies (Maturity Levels 1–3) |

> These libraries are starting points. Custom frameworks can be imported via CSV, and custom templates can be built, duplicated, or imported as JSON.

---

## Stack

| Layer | Technology |
|-------|-----------|
| Runtime | Node.js >= 26.15.1 |
| Framework | Next.js 16 (App Router) + TypeScript ^6 |
| Database | PostgreSQL + Prisma ^7 |
| UI | Tailwind CSS v4 + shadcn/ui (light/dark) |
| Tables | @tanstack/react-table |
| Auth | Auth.js v5 (credentials + SSO) |
| Email | Nodemailer SMTP + React Email templates |
| Charts | recharts |
| Reports | @react-pdf/renderer |
| Markdown | @uiw/react-md-editor, react-markdown, marked |
| Deployment | Docker Compose |

---

## API

Authenticated REST API under `/api/v1/`. Authenticate via session cookie (web login) or Bearer token (API key generated in Admin → API).

| Resource | Endpoints |
|----------|-----------|
| **Vendors** | `GET/PUT/DELETE /api/v1/vendors/{id}`, `GET /api/v1/vendors/external/{externalId}` (lookup by external ID), list, import, export, score, assessments, certifications |
| **Assessments** | `GET /api/v1/assessments` (list with filters), `GET /api/v1/assessments/{id}` (full detail) |
| **Findings** | `GET /api/v1/findings` (filters: status, severity, vendor), `PATCH /api/v1/findings/{id}` (status update) |
| **Frameworks** | `GET /api/v1/frameworks` (list), `GET /api/v1/frameworks/{id}` (detail with controls), `DELETE /api/v1/frameworks/{id}` (delete) |
| **Dashboard** | `GET /api/v1/dashboard` — portfolio metrics, RAG distribution, top deficient controls |
| **Audit** | `GET /api/v1/audit` — paginated, filterable audit log (JSON or CSV) |

Evidence and attachment files are served through authenticated routes (`GET /api/files/[evidenceId]`, `GET /api/attachments/[attachmentId]`) or token-scoped portal evidence routes; the public brand logo and published Trust Center assets use dedicated public routes. Full interactive docs: **http://localhost:3000/docs**.

---

<details>
<summary><strong>Reverse Proxy Configuration</strong></summary>

The app is designed to run behind a TLS-terminating reverse proxy (Caddy, nginx, Zoraxy, Azure Application Gateway, etc.). Auth.js runs with `trustHost` enabled.

**Your proxy must forward:**
- `Host` / `X-Forwarded-Host` — public hostname
- `X-Forwarded-Proto` — `https`
- `X-Forwarded-For` — client IP (for rate limiting and API key IP allowlists)

**Required configuration:**
- Set `APP_URL` to your public HTTPS URL (e.g. `https://risk.example.com`)
- Set `TRUSTED_PROXY_COUNT` to the number of trusted proxies (required in production; Compose defaults to `1` behind a single proxy like Caddy/nginx, or set `CLIENT_IP_HEADER`)
- Cap request bodies at **25 MB** by default and allow **105 MB** only for `/api/portal/` when portal uploads can reach 100 MB (or `maxUploadMb + 5 MB` if you lower it); set request/read/send timeouts to at least **300 seconds** for large uploads
- Do not expose port 3000 publicly — route only through the proxy
- In production `AUTH_URL` defaults to `APP_URL`; in development it stays unset so Auth.js follows the request host/port. Set `AUTH_URL` explicitly only if auth must use a different origin

**Caddy** (`Caddyfile`, `TRUSTED_PROXY_COUNT=1`):
```caddy
{
    servers {
        timeouts {
            read_body 300s
            write 300s
        }
    }
}

risk.example.com {
    @portal_uploads path /api/portal/*
    handle @portal_uploads {
        request_body {
            max_size 105MB
        }
        reverse_proxy app:3000
    }
    handle {
        request_body {
            max_size 25MB
        }
        reverse_proxy app:3000
    }
}
```

**nginx** (`TRUSTED_PROXY_COUNT=1`):
```nginx
server {
    listen 443 ssl;
    server_name risk.example.com;

    client_max_body_size 25m;
    client_body_timeout 300s;
    proxy_read_timeout 300s;
    proxy_send_timeout 300s;

    ssl_certificate     /etc/ssl/certs/risk.example.com.pem;
    ssl_certificate_key /etc/ssl/private/risk.example.com.key;

    proxy_set_header Host $http_host;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_set_header X-Forwarded-Host $http_host;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;

    location /api/portal/ {
        client_max_body_size 105m;
        proxy_pass http://app:3000;
    }

    location / {
        proxy_pass http://app:3000;
    }
}
```

</details>

---

## Operations

### Scheduled jobs

Jobs run inside the app by default — every five minutes, no external scheduler needed. Check **Admin → Scheduling** for the last run time; disable the built-in scheduler there if you'd rather trigger externally. In a multi-instance deployment, the database-backed lease prevents overlapping runs under normal operation when all instances keep the scheduler enabled, and a run aborts remaining jobs if lease renewal is lost or the lease expires; lease timing uses the application clock, so keep hosts synchronized. To use a single scheduler, set `SCHEDULER_ENABLED=false` on independently configured instances that should not run it (or on all instances when using external triggers):

```bash
curl -H "x-cron-secret: $CRON_SECRET" http://localhost:3000/api/cron/run
```

Triggers: vendor reminders, overdue escalations, certification/contract expiry notices, pending scoring recalculation retries, scheduled portfolio board pack delivery, stored legacy recurring assessment schedules, audit log pruning, email log pruning, webhook trigger pruning, orphaned file sweep, and the daily GitHub release update check when enabled.

### Testing

Integration tests hit a real PostgreSQL database and delete/reset data. Run against a dedicated test database whose name is `test` or ends with `_test`/`-test` (other names are refused unless `ALLOW_TESTS_ON_THIS_DB=1`), with `AUTH_SECRET` and `APP_ENCRYPTION_KEY` (32+ characters) configured in `.env` or the shell. Playwright also runs against the standalone production build, reads `DATABASE_URL` directly, and refuses to start if port 3000 is already in use:

```bash
# One-time prerequisites
npx prisma generate
npx playwright install chromium

# Create, migrate, and seed the test database
docker compose exec db createdb -U mitch mitch_risk_test
export TEST_DATABASE_URL="postgresql://mitch:<db-password>@localhost:5432/mitch_risk_test?schema=public"
DATABASE_URL="$TEST_DATABASE_URL" npx prisma migrate deploy
DATABASE_URL="$TEST_DATABASE_URL" npx prisma db seed

# Unit and integration tests
TEST_DATABASE_URL="$TEST_DATABASE_URL" npm run test

# Playwright e2e (production build; stop any dev server on port 3000 first)
export DATABASE_URL="$TEST_DATABASE_URL"
npm run build
npm run test:e2e
```

### Release smoke test

Check a running deployment (including one behind a trusted reverse proxy) without touching the database directly:

```bash
# Public checks only
SMOKE_BASE_URL=https://risk.example.com npm run smoke

# Authenticated checks (admin session, dashboard, APIs, exports, PDFs, media exemption)
SMOKE_BASE_URL=https://risk.example.com \
SMOKE_ADMIN_EMAIL=admin@example.com \
SMOKE_ADMIN_PASSWORD='<admin-password>' \
SMOKE_EXPECT_VERSION=1.9.3-rc.1 \
npm run smoke

# After running the demo seed, also require demo data to be present
SMOKE_EXPECT_DEMO=1 npm run smoke
```

Optional API-key checks: set `SMOKE_API_KEY` (valid key), `SMOKE_BLOCKED_API_KEY` (key whose allowed IPs do not match), and `SMOKE_RATE_LIMITED_API_KEY` (key with a low custom rate limit) to verify API-key auth, IP allowlisting, and `429 Retry-After`. Set `SMOKE_CRON_SECRET` and `SMOKE_RUN_CRON=1` to exercise the authorized cron trigger.

### Backup

The database backup scripts require an explicit password via `PGPASSWORD` (or a libpq `PGPASSFILE`); there is no default password. `DB_USER`, `DB_NAME`, `DB_HOST`, `DB_PORT`, and `BACKUP_DIR` can be overridden and default to the Compose values.

```bash
# Database (bash)
PGPASSWORD='<db-password>' ./scripts/backup.sh

# Database (PowerShell)
$env:PGPASSWORD = '<db-password>'
.\scripts\backup.ps1

# Optional overrides (environment variables for both scripts; PowerShell also accepts -DbUser/-DbName/-DbHost/-DbPort/-BackupDir):
# DB_USER=... DB_NAME=... DB_HOST=... DB_PORT=... BACKUP_DIR=... ./scripts/backup.sh

# Evidence files
docker run --rm -v mitch-risk_evidence_data:/data -v "$PWD":/backup alpine \
  tar czf /backup/evidence-$(date +%F).tar.gz -C /data .
```

Both scripts check `pg_dump`'s exit status, write to a temporary file and move it into place only after a successful non-empty dump, and remove partial files on failure. They keep the 7 most recent backups.

> Do not run `docker compose down -v` unless you intend to wipe data.

---

## Documentation

| Document | Description |
|----------|-------------|
| [User Documentation](https://risk.mitchforge.com) | VitePress-powered site with guides, API reference, and deployment instructions |
| [Architecture](ARCHITECTURE.md) | Full platform architecture with diagrams |
| [Security](APPSECURITY.md) | Security architecture, hardening, and risk register |
| [Cloud Storage](STORAGE.md) | AWS S3 and Azure Blob configuration |
| [SSO](SSOConfig.md) | Entra ID, Google, and generic OIDC setup |
| [Internationalization](docs/advanced/internationalization.md) | Language selection, catalogs, and adding a new language |
| [Security Policy](SECURITY.md) | Vulnerability reporting, supported versions, security model |
| [Privacy Policy](PRIVACY.md) | Data processing, retention, vendor portal privacy, cookies |

---

## Contributing

While I believe AI can be a powerful tool for development — and I personally use AI assistants to help manage documentation and reviews — it must remain a tool in the hands of a capable developer. In this project, **you are the pilot**; you are responsible for coding, confirming, and refining your contributions.

To help those using AI tools, I've created an [AGENTS.md](AGENTS.md) file specifically for your assistants to follow. Please ensure your agent adheres to these guidelines, as non-compliant code will be rejected regardless of how well it functions.

Most importantly, please ensure you **fully understand the code you are submitting**. A "black box" approach where AI generates code that the human contributor doesn't understand is not permitted here.
