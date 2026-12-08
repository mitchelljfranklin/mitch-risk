# Mitch‑Risk v1.8.0 — Release Notes

*Released 8 December 2026.*

## 🛡️ Headline: Hardened by default, with an audit trail that explains itself

This release is a broad security and usability pass. Access control is tighter across SSO, sessions, delegated administration, the vendor portal and the REST API; the audit log now records meaningful field-level changes and login context; and the application finally has a consistent page-width model for dense tables, detail pages and editors.

The main themes are:

- Security hardening across authentication, authorization, portal access, exports and deployment.
- An audit log that shows who changed what, when, from where, and to which value.
- A true customer-responsibility view in the risk register.
- A shared page frame so navigation no longer changes the content width.
- Reliability fixes for scoring, review preservation, uploads and malformed input.
- The Node.js 26.14.0 LTS runtime baseline from `v1.7.0`, with refreshed dependencies.

## 🔐 Security

- **Vendor portal:** password protection is enforced server-side on every portal page and Server Action. Access tokens are encrypted at rest with AES‑256‑GCM; legacy plaintext tokens are backfilled.
- **SSO:** verified email is required before using an SSO address as identity. Entra ID requires an allowed domain and can no longer link to an existing local account by matching an email claim. Unknown identities are auto-provisioned only with a domain restriction and explicit default role.
- **Sessions:** a per-user session generation revokes existing JWTs on password change, disablement or deletion. The configured idle timeout is enforced through `users.lastActiveAt`. SSO-only mode is server-enforced and has a one-time break-glass path.
- **Delegated administration:** users and role managers cannot grant, create, reset, disable, delete or edit roles above their own permission set. Template section/question changes verify parent ownership, and attachment access is scoped to the owning entity type.
- **API keys and webhooks:** API-key permissions are limited to the creator's permissions, and webhook management requires vendor and assessment read access because payloads contain that data.
- **Exports and outbound requests:** CSV exports neutralise formula-leading cells. SSRF validation rejects private/reserved ranges, mapped IPv6 addresses and redirects for webhooks and trust-center image fetches. Markdown link schemes are validated without entity decoding. The unconfigured `X-Real-IP` header is no longer trusted.
- **Deployment:** Compose now requires `POSTGRES_PASSWORD`, `AUTH_SECRET`, `APP_ENCRYPTION_KEY` and `CRON_SECRET`; the database port is bound to localhost. First-run setup claims the initial administrator inside a serializable transaction.
- **Rate limiting and workflow gates:** rate limiting is hardened against store exhaustion and prefix-based API-key budget exhaustion. Send-back requires a submitted or under-review assessment, and vendor edits invalidate prior reviewer approvals for changed answers.

## 🧾 Audit trail

- **Readable history:** every audit write can snapshot the target entity name, so deleted entities still show a name instead of an opaque ID.
- **Field-level changes:** vendors, roles, certifications, template metadata, profiles, assessments, findings, responsibility actions and comments record which fields changed.
- **Before/after values:** safe fields include their previous and new values. Passwords, secrets and attachments are never stored as values; role permission changes record permission keys, and settings saves record changed keys only.
- **Login context:** `LOGIN` entries record the client IP address, browser user agent and identity provider.
- **Cleaner records:** unchanged finding statuses and no-op settings saves no longer create misleading or empty audit rows. Certification attachment add/remove events are audited, and certification dates are validated before diffing.
- **Localized UI:** field labels, change rows, notes, comments, permissions, attachment names and login context are presented in the selected language.
- **API attribution:** every v1 write is audit logged with API-key attribution.

## 🧭 Customer responsibility

- The risk register **Show → Customer responsibility** option now switches views instead of appending responsibility items below every finding.
- Findings, pagination and finding-only filters are hidden in that view.
- Responsibility actions can be filtered by their own status and by vendor.

## 🖥️ Page width and layout

- **Three page widths:** Constrained (`72rem`), Wide (`96rem`) and Full (unbounded), configurable in **Admin → Appearance**.
- **Dense routes stay readable:** audit, email tracking, API, webhooks, users, roles, trust-center management, vendors, assessments, templates, frameworks, risk register and self-assessment use at least Wide even when the global setting is Constrained.
- **Shared entity frame:** vendor, assessment, template and framework detail/edit pages use the same content width. New vendor, new template, new assessment, add question, self-assessment and import pages now use that frame too.
- **No navigation jump:** vendor detail and vendor edit render at the same width, and the vendor form has been rebuilt as a proper two-column grid.
- **Consistent loading:** loading skeletons follow their final page frames.
- **Intentional exceptions:** the dashboard remains full-width, while profile and template preview remain focused narrow views.

## ⚙️ Runtime and dependencies

- **Node.js:** the runtime remains **Node.js 26.14.0 LTS**, supported until **30 April 2029**. The Node 26 upgrade shipped in `v1.7.0`; there is no further Node runtime change in `v1.8.0`. The Docker base image (`node:26.14.0-slim`), `.nvmrc`, `engines.node` and `@types/node` (26.6.11) remain aligned on that line.
- **Application framework:** Next.js remains on 16.4.6.
- **Dependency refresh:** `@aws-sdk/client-s3` 3.1178.0 → 3.1181.0, `@uiw/react-md-editor` 4.1.1 → 4.2.6, `lucide-react` 1.81.0 → 1.84.0, `nodemailer` 10.6.1 → 10.6.2, `react-email` 6.11.16 → 6.11.17, `recharts` 3.11.1 → 3.11.3, and `eslint` 10.15.0 → 10.16.0.
- **Documentation:** the Node 26 upgrade is recorded as complete, and the SBOM dependency versions are refreshed.

## 🔧 Fixes and reliability

- Corrected scoring when expected answers are missing or zero-scoreable, made YES/NO matching case-insensitive, and rejected empty numeric answers.
- Reviews are invalidated only for answers the vendor actually changed; vendor trends are calculated oldest-first and aggregates refresh when an assessment is deleted.
- Large uploads work above the old 100 MB ceiling, with safer client-side size/type validation and reverse-proxy guidance.
- Trust-center editors no longer render nested sheets; responsibility attachment removal no longer submits the update form.
- Negative or malformed pagination and form values no longer reach Prisma; duplicate vendor external IDs return `409` on REST import.
- Framework gap calculation uses one database query, and all-vendor CSV export is generated on demand through a permission-gated Server Action.
- The demo seed date range was fixed so the demo dataset generates reliably.

## 🚀 API and operations

- REST v1 writes dispatch finding-resolved webhooks and use centralized, atomic framework-delete guards.
- Vendor enums/dates align with the database and OpenAPI; invalid owners are rejected.
- File and auth routes return JSON `401`/`403`/`429` responses with `Retry-After`. `/v1/vendors` is paginated, and CSV exports include all matching rows.
- Admin → Health can check for newer stable GitHub releases once per day. The check uses a fixed API URL, sends no instance data, ignores prereleases, validates the response and only links to release notes. It can be disabled and never downloads or installs anything.
- The standalone server binds to `0.0.0.0` for Docker healthchecks, and environment files are excluded from the build context.

## 🧪 Validation

- **Node.js 26.14.0 LTS** runtime confirmed in the Docker image.
- **779 unit and integration tests** pass across **107 files**.
- **Playwright: 95 passed / 1 skipped**, including new page-width, shared-frame and customer-responsibility coverage.
- Typecheck passes; lint reports no errors (nine pre-existing warnings).
- Production build and Docker image build pass.
- Docker image is healthy; production smoke test passes for login, dashboard, demo vendors, build version and audit login context.
- Demo seed creates 50 vendors, 65 assessments and 13 certifications.
- Independent peer review found no blocking issues; loading-skeleton, route-list and unit-test gaps were addressed before the final build.

## ⬆️ Upgrading

Pull the new `v1.8.0` or `latest` image and restart.

**Database:** the release adds the `20261207150000_add_audit_entity_name` migration and encrypts portal tokens at rest. The Docker image applies migrations automatically on startup. Keep `APP_ENCRYPTION_KEY` stable — changing it makes encrypted secrets and portal tokens unreadable.

**Compose secrets:** `POSTGRES_PASSWORD`, `AUTH_SECRET`, `APP_ENCRYPTION_KEY` and `CRON_SECRET` are required. The database port is bound to localhost.

**Reverse proxy:** set `TRUSTED_PROXY_COUNT` to the real proxy hop count, or set `CLIENT_IP_HEADER` when the proxy provides a dedicated client-IP header. Otherwise client-IP rate limiting and API-key allowlists share one identity.

**SSO:** Entra ID requires an allowed domain and no longer links existing local accounts by email. Review auto-provision role settings and keep a break-glass URL if local sign-in is disabled.

**API clients:** `/v1/vendors` is paginated, invalid owners/dates are rejected, rate-limited responses include `Retry-After`, and API-key permissions are constrained to the creator.

**Appearance:** `pageWidth` now accepts `constrained`, `wide` or `full`. Existing `constrained`/`full` values remain valid; no migration is required.

## 📝 Notes and known limitations

- Long text controls intentionally use the shared page frame; profile and template preview remain narrow.
- Audit metadata still renders some enum values and owner/assignee IDs raw.
- Failed login attempts are not audit logged; successful logins are.
- OAuth/SSO login metadata uses request headers in the auth callback and has not been exercised against a live external IdP in this release validation.
