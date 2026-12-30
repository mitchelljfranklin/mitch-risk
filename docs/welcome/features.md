# Features

Mitch‑Risk is a white-label, lightweight, self-hosted third party vendor risk management solution. Here's everything it can do.

---

## Questionnaires

- **12 question types** — YES_NO, MULTIPLE_CHOICE, MULTI_SELECT, COMBOBOX, CHECKBOX, FREE_TEXT, URL, EMAIL, DATE, NUMERIC, RATING, FILE_UPLOAD
- **WYSIWYG Markdown editor** for question help text with live preview
- **Conditional logic** with match-all (AND) and match-any (OR) rule groups and 10 operators (equals, not equals, contains, not contains, >, <, ≥, ≤, answered, not answered)
- **Template versioning** — publish, unpublish, version, and duplicate templates
- **JSON import/export** via step-by-step wizard for template portability
- **Full out-of-the-box questionnaires** for NIST CSF 2.0, ISO 27001, SOC 2, and Essential Eight — one auto-scored question per control
- **Built-in questionnaires are starting points** - customise, duplicate, or replace them with your own framework controls and questions
- **Reorder** sections and questions with ↑/↓ buttons
- **Template preview** — see the questionnaire as the vendor will see it

## Vendor Portal

- **No-login secure links** with 256-bit opaque tokens (SHA-256 hashed)
- **Rich Markdown help text** rendered for each question
- **Optional password gate** (bcrypt at 12 rounds)
- **Auto-save** with progress persistence, resume capability, and visible error/retry feedback
- **Expiry and revocation** — revoke a link and it stops working immediately
- **Conditional question visibility** — questions show/hide based on previous answers with smooth CSS transitions; `equals`/`notEquals` comparisons are case-insensitive
- **Section stepping** — multi-section questionnaires show one section per page with Back/Continue navigation and a review page before submission

## Vendors

- **CSV bulk import/export** with upsert support, plus a multi-section single-vendor CSV export (risk summary, assessments, certifications, responsibilities, framework coverage, findings)
- **External ID** field to cross-reference vendors in other systems
- **Drag-and-drop file upload** for attachments and certifications
- **Vendor list summary cards** (total vendors, assessed/never-assessed, average score with quarter delta, permission-gated open findings)
- **Vendor detail pages** with KPI strip, risk profile band (inherent risk level, residual score and RAG band, trend, residual score history chart), two-column overview, certifications, and tabs: Overview, Compliance, Responsibilities, Findings, Assessments
- **Risk owner, data sensitivity, service description, contract renewal date, contract value, geographic risk**
- **Custom tags** for grouping and filtering
- **Side-by-side vendor comparison** with persistent pickers and guidance when a vendor has fewer than two assessments
- **Bulk send** assessments to multiple vendors via 3-step wizard
- **Rows/Cards view toggle** (persisted per browser), with compact RAG score rings on vendor cards

## Scoring & Compliance

- **Weighted RAG scoring** with configurable thresholds
- **4 risk weights** per question (Critical, High, Medium, Low)
- **Maps answers to** ISO 27001:2022 (93 controls), SOC 2 (51 TSC), NIST CSF 2.0 (129 subcategories), and Essential Eight (55 controls)
- **Auto-generates findings** from non-compliant answers
- **Domain comparison bars** per vendor per framework — current vs previous scored assessment with RAG colouring and percentage-point deltas
- **Per-framework control results** grouped by domain with Compliant / Partial / Gap / Not assessed labels, percentages, KPI strip, status overview, and links to control guidance
- **Per-framework control compliance view** with red/amber/green per control
- **Compliance radar** — secondary toggle to the domain comparison chart; risk-weighted domain compliance with current vs previous assessment overlay
- **PDF compliance reports** per vendor/framework — domain compliance table (radar values) plus per-control heatmap, ready for auditors — and a portfolio-wide framework compliance and gaps report
- **Framework gap report** — which controls have no question coverage across all templates

## Customer Responsibility Tracking

- **Shared responsibility checklist** per vendor certification
- **Auto-generated** when a certification is saved with "Compliance actions required"
- **Track your obligations** — SOC 2 requires you to enforce MFA, conduct access reviews, classify data, and more
- **Statuses:** Pending, In Progress, Completed, Not Applicable
- **Assign to team members**, add notes, attach evidence
- **Dedicated Responsibilities tab** with summary sidebar (status counts, progress bar, how-it-works note)
- **Progress bar** per certification using semantic status tones (success when complete, accent while in progress) — not RAG thresholds
- **Split compliance view** — Vendor compliance, Your compliance, and latest assessment cards, framework compliance cards with assessed controls and gaps, and domain compliance bars with framework/domain control counts and a configured RAG legend on the Compliance tab
- **Risk register integration** — segmented Findings / Customer responsibilities views with view-specific headings and badges, linked note-bearing statistics cards, filters, callouts, compact finding cards, and detail-rich responsibility cards
- **Admin-controlled** — mark any control in any framework as shared responsibility
- **CSV framework import** supports `is_shared_responsibility` column

## Review & Collaboration

- **Assessment lifecycle workspace** — stepper, status guidance, metadata, in-place response filters/search/next pending, collapsible sections, stacked review progress including unanswered questions, configurable threshold score/section bars, findings slide-over, and unified Vendor access card with confirmed regeneration and non-edit-safe revoked state
- **Draft workspace** — draft details editor beside the Vendor access send/generate-link controls
- **Vendor-visible comments while editable** — comments and clarification notes in the editable portal, where vendors can post a new per-question comment; submitted portal shows formatted answers, evidence files, and vendor-visible comments
- **Review decisions** — Approve each answer or Request clarification
- **Threaded internal comments** with vendor visibility controls (Internal / Visible to vendor); vendor portal comments are added per question rather than threaded
- **Collapsible review panel** on assessment detail
- **Send back to vendor** workflow for corrections and resubmission
- **Per-question review progress** with expand/collapse toggles
- **Reviewer notification** email on submission

## Findings & Risk Register

- **Cross-vendor risk register** — every finding across all vendors in one place, with linked KPI cards, priority filters and sorting help, dark bulk-status selection, open-age and assessment-answer context, and a severity-aware status sheet
- **Auto-generated findings** from non-compliant assessment answers
- **Status lifecycle** — Open, Remediated, Risk Accepted
- **Resolution notes** and resolver tracking
- **Filter by** severity, status, vendor, and responsibility status (Findings and Customer responsibilities views)
- **Bulk status update** with select-all-on-page and per-finding slide-over status editor
- **Customer responsibility actions** — segmented risk register view with vendor links, framework labels, status filtering, evidence counts, updated dates, and notes

## Dashboard & Reporting

- **Operational dashboard** with vendors monitored, open findings, assessments in flight, and average score cards; shared metric definitions with Portfolio overview
- **Risk posture chart** with a Score / Findings toggle and configurable green-threshold target line
- **Recent assessments** table and an **Assessments created** per-day chart (UTC, visible Y-axis, 7/30/90-day selector, real empty state)
- **Open findings by severity** (shared card), **upcoming reviews**, and **assessment coverage** (separate freshness buckets and overlapping framework mapping) in the dashboard rail
- **Portfolio overview** screen with summary stats aligned to the Needs attention card, compact Needs attention Area / What / Count triage table with slide-over detail sheets, restricted-view explanation when Assessments: view is missing, loading/error states, collapsed certificates & contracts preview, balanced analytics, shared coverage and severity cards, top deficient controls, and highest-risk vendors
- **Certificates & contracts** expiry and renewal tracking on Portfolio overview and in the obligations PDF
- **PDF reports**: portfolio report, vendor risk profile, audit evidence pack, portfolio framework compliance and gaps, risk register, obligations schedule, and assessment operations — each scoped by the caller's permissions
- **Scheduled portfolio board pack** delivered by email with the full portfolio PDF attached
- **CSV exports**
- **Sortable, filterable data tables** across vendors, assessments, findings, and audit log
- **Sticky header** and **scroll-to-top** button

## Certifications & Key Dates

- **Record vendor certifications** — SOC 2, ISO 27001, and custom attestations
- **Expiry tracking** with Valid / Expiring Soon / Expired status badges
- **Cron-sent reminders** at 30 and 7 days before expiry to the risk owner
- **Contract renewal date** tracking with overdue flag
- **Evidence attachment** for certification documents (SOC 2 reports, ISO certificates)

## Trust Center

- **Public page** at `/trust` — no login required, branded with your logo and colours, light/dark theme selector
- **Compliance badges** with uploaded images, verification links and expiry labels
- **Security documents** for public download (policies, reports, DPAs) with publish toggles
- **Subprocessor table** — name, purpose, data location, website, logos by upload or fetched URL
- **Markdown sections** for overviews, FAQs and disclosures
- **Reorder every block** — chevron up/down controls in the manager
- **Invite email footer** — optional trust-center link on every vendor invite
- **Unified Trust Center workspace** — Content and Settings tabs (including page-load and document-download rate limits), legacy `/admin/trust-center` redirect, and one Manage sidebar entry
- **Per-IP rate limits** for public page loads and document downloads

## API

- **REST v1** under `/api/v1/` — vendors, assessments, findings, frameworks, dashboard, audit
- **Session cookie auth** (web login) + **API key auth** (Bearer tokens)
- **Permission-scoped API keys** — limited to the creator's permissions at creation and intersected with their current role on every request; disabled when the creator is disabled or deleted
- **Per-key permission scoping** with 25 resource:action permissions
- **IP allowlisting** with IPv4/IPv6 CIDR support
- **Configurable API key expiry** (30/90/180/365 days or permanent)
- **Rate limiting** per API key
- **Interactive Swagger UI** at `/docs`

## Webhooks

- **5 event types** — ASSESSMENT_SUBMITTED, ASSESSMENT_OVERDUE, FINDING_CREATED, FINDING_RESOLVED, CERTIFICATION_EXPIRING
- **HMAC-SHA256 signed** Generic payloads with per-endpoint server-side signing secrets (`X-MitchRisk-Signature`); Slack, Teams, and Discord presets use their own URL auth
- **Platform presets** — Generic JSON, Slack Block Kit, Microsoft Teams Adaptive Card, Discord Embed
- **Configurable** in Admin → Webhooks (Admin by default; requires webhooks:manage plus vendor and assessment view permissions)

## Access Control

- **3 system roles** — Admin (all permissions, locked), Reviewer (write + review), Viewer (read-only)
- **Custom roles** with any subset of 25 resource:action permissions
- **Permission enforcement** on every server action, API route, and page
- **UI controls hidden** (not greyed) — Viewer sees a clean read-only screen
- **Sidebar** and **admin sections** permission-filtered
- **SSO** — Microsoft Entra ID, Google Workspace, and generic OIDC providers
- **SSO-only mode** with break-glass emergency access

## Email

- **SMTP provider-agnostic** — SendGrid, Mailgun, custom SMTP
- **React Email templates** with configurable subject and body
- **Template types** — Invite, Invite (password protected), Reminder, Escalation, Submission notification, Clarification / send-back, Password reset, Expiry
- **Password-protected invite** template with inline password
- **Markdown-to-HTML** conversion at send time
- **Email tracking** page with filterable sent/failed log and retry button
- **Send test** action that verifies delivery using saved SMTP settings (save changes first)

## Automation

- **Built-in scheduler** — runs every five minutes inside the app; no external cron required (optional external triggering via the secured `GET /api/cron/run` with `CRON_SECRET` header)
- **Vendor reminders** at configurable offsets before due date
- **Overdue escalation** with configurable threshold
- **Certification and contract expiry/renewal reminders** at 30 and 7 days
- **Scheduled portfolio board pack** delivery (weekly or monthly UTC)
- **Legacy stored recurring schedules** still run automatically and advance their next review date (recurrence is not configurable from the UI/API)
- **Audit log pruning** and email log pruning
- **Orphaned file sweep** for unreferenced storage files
- **Daily GitHub update check** when enabled

## Security

- **bcryptjs** at 12 rounds for passwords, API keys, break-glass tokens, and portal passwords
- **AES-256-GCM** encryption for SMTP credentials, SSO secrets, cloud storage keys, and the portal token re-display copy at rest
- **Nonce-based strict-dynamic Content Security Policy**
- **Server-enforced idle timeout** through `users.lastActiveAt`, with a configurable window and server-side session generation revocation
- **Permission-contained API keys** — keys can only carry permissions their creator holds, are bounded by the creator's current role, and are disabled when the creator is disabled or deleted
- **Non-root container** (`USER node`) with resource limits in Docker Compose
- **Break-glass emergency access** with 24-hour expiry and single-use consumption
- **Magic-byte file signature validation** on all uploads
- **Rate limiting** on login, portal, API, file uploads, password reset, and break-glass
- **Admin health update check** against the public GitHub release feed, cached daily and opt-out
- **Proxy-aware client IP** resolution (trusted-hop `X-Forwarded-For`)

## Storage

- **Local disk** (default) — configurable path
- **AWS S3** and **Azure Blob Storage** — configure via Admin → Storage
- **Single storage interface** — save, read, delete, list
- **Polymorphic attachment model** — evidence attached to any entity
- **Evidence preview** for PDFs and images in a slide-out sheet

## Deployment

- **Docker Compose** (app + PostgreSQL) for self-hosted deployments
- **Pre-built image** from GitHub Container Registry (`ghcr.io/mitchelljfranklin/mitch-risk`)
- **Portainer template** available for one-click stack deployment
- **Reverse proxy** support — Caddy, nginx, Zoraxy, Azure Application Gateway
- **Azure Container Apps** deployment guide
- **Auto-applied Prisma migrations** on container start
- **Idempotent seed** — frameworks, controls, starter + full questionnaires, and settings

## Self-Assessment

- **Self-assess** your own organisation against ISO 27001, SOC 2, NIST CSF, or Essential Eight
- **Same portal experience** as vendor assessments
- **Past assessments list** with scores and dates
- **Direct portal redirect** after creation
