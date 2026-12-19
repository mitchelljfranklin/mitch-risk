# Mitch‑Risk v1.9.0 — Release Notes

*Released 19 December 2026.*

## 🎨 Headline: UI refresh, aligned reports, and a hardened API surface

This release delivers the UI refresh and style-guide alignment together with a cross-application pass over PDFs, imports/exports, and the API-key REST surface. The result is a simpler, more consistent interface with tighter permission boundaries and more reliable operational tooling.

The main themes are:

- A cohesive UI refresh with shared page frames, guided style-guide rules, and polished dense workspaces.
- PDF reports aligned with current data, styling, localization, and caller permissions.
- Reliable CSV/JSON import/export round-trips with strict validation and useful row-level errors.
- Permission-scoped REST API responses, consistent JSON errors, complete vendor/assessment detail, and hardened API-key authentication.
- Release engineering: CI Vitest coverage, docs build checks, build provenance, and a reusable HTTP smoke test.

## 🎨 UI refresh and design system

- Completed UI refresh batches across the internal workspace, vendor/assessment/template/framework surfaces, admin screens, and shared composites.
- Finalised `STYLEGUIDE.md` and the live `/style-guide` reference, including token-driven semantic colours, RAG data-only colour roles, typography, spacing, and component samples.
- Added responsive and dark-mode polish across tables, forms, cards, dashboards, and mobile viewports.
- Improved in-place list/filter/paging interactions across vendors, assessments, risk register, audit, and admin log tables.
- Refreshed documentation and mockups to reflect the current design system.

## 📄 PDF reports

- Shared PDF report kit/runtime for consistent layout, typography, headers, footers, and locale-aware formatting across assessment, evidence-pack, vendor, portfolio, framework, risk-register, obligations, and assessment-operations reports.
- Fixed contrast-safe RAG text tokens so report colours remain legible in both themes.
- Portfolio and board-pack reports enforce failed-email permission scoping; board packs exclude failed-email metrics.
- Assessment reports use completed timestamps, rendered score weights, formatted answers, current vendor naming, finding status/resolution/resolver details, severity accents, and reject non-reportable statuses.
- Framework reports use framework-specific ratios/counts and latest assessment data; vendor reports include inherent risk, next review, customer responsibility/framework sections, full assessment history, snapshot certification status, and finding resolution metadata.
- Obligations and portfolio snapshot calculations use consistent UTC month math and current clocks.

## 📥 Imports and exports

- Template JSON export includes stable question IDs; import validates structure, nullable fields, options, expected answers, and conditional logic, rejects malformed/unknown references, and remaps conditional-logic question IDs on import.
- Template import strips UTF-8 BOMs, reports precise validation errors, and exports a safe RFC 5987 filename with an ASCII fallback.
- Vendor CSV import validates emails, dates, enums, and risk-owner emails; resolves `owneremail` only to active users; preserves omitted columns and existing owners during partial updates; supports `owneremail` in list export; and reports row-level errors in the UI.
- Vendor CSV partial-success flow no longer permits duplicate resubmission: results expose an explicit “Import another file” reset path and clear stale state.
- Framework CSV import rejects header-only, wrong-type, oversized, and malformed files; skips blank lines; supports optional guidance; and preserves row order.
- Assessment list and single-assessment CSV exports include recurrence/next-run columns, formatted dates, richer metadata, and finding lifecycle/resolution fields.
- Vendor exports include recurrence/next-run and certification notes; audit metadata renders API attribution and external IDs.

## 🔐 REST API and API-key security

- Permission scoping tightened:
  - `/api/v1/vendors/{id}/assessments` requires both `vendors:view` and `assessments:view`.
  - Vendor detail/external lookups include `assessments`/`history` only with `assessments:view`.
  - Vendor score includes `assessmentCount`/`latestScore` only with `assessments:view`.
  - `/api/v1/dashboard` returns a vendor-only path with assessment/finding metrics zeroed/empty without `assessments:view`.
  - Vendor framework compliance report requires `assessments:view` and the UI action is hidden without it.
- Assessment detail now returns correct shared-responsibility control IDs (by control ID), evidence metadata, conditional logic, reviewer details, `completedAt`/`nextRunAt`, comment question/parent associations, and no duplicate threaded replies.
- Vendor detail returns profile fields, owner/ownerId, and vendor attachments (without storage keys); OpenAPI schemas updated for dates, enums, nullability, evidence, attachments, and certification counts.
- Invalid vendor tier filters no longer cause a 500; list endpoints support documented sort/pageSize controls; certifications batch attachment lookups; framework controls expose `isSharedResponsibility`.
- Standardised JSON error envelopes and generic 500 handling across files, attachments, exports, docs, email preview, cron, trust endpoints, and v1 routes.
- Vendor updates reject malformed `tags`, record changed-field/values audit metadata, and deletions snapshot entity names; import audit action naming is documented.
- API-key auth:
  - Per-key custom rate limits are honoured (no global default IP cap before key verification).
  - Failed authentication attempts are isolated in a separate per-IP bucket.
  - Browser-session API requests are per-user rate-limited, with evidence/attachment media downloads exempt to protect inline previews.
  - Rate-limited responses include the remaining `Retry-After` window.
  - IP allowlists accept comma/newline-separated entries and validate/normalise IPv4, IPv6, compressed IPv6, embedded IPv4, and CIDR ranges.
  - Admin API-key creation validates allowlist entries and positive integer rate limits inline.
- Evidence download `Content-Length` uses actual response body length.

## 🧰 Release engineering

- Added a CI Vitest job with PostgreSQL migrations and seed, plus docs build validation in the quality job.
- Docker image builds can record the source commit via a `GIT_COMMIT` build argument; publish workflow passes the GitHub SHA.
- Added `npm run smoke` (`scripts/smoke-test.mjs`) for repeatable HTTP smoke tests against deployed instances, including authenticated APIs, exports, PDFs, OpenAPI, media-session exemption, optional API-key/IP/rate-limit checks, and optional cron execution.
- Version bumped to `1.9.0` across application metadata, Docker build info, architecture/security docs, and SBOM documentation.

## 🧪 Validation

- **Unit and integration:** 159 test files / 1,099 tests passed against PostgreSQL 17.
- **Precheck:** typecheck passed; lint passed with 0 errors (existing warnings only); Prettier check passed.
- **Build:** production Next.js standalone build passed; docs VitePress build passed; OpenAPI mirrors byte-identical.
- **Playwright:** 170 passed / 1 skipped on the release codebase.
- **Docker upgrade rehearsal:** pulled existing `v1.8.0` image, initialised a fresh database through the setup page, ran the demo seed (50 vendors, 65 assessments, 244 findings), backed up the database, then upgraded to the `v1.9.0-rc.1` image. Both new migrations applied automatically (47 total, 0 unfinished), seed was skipped via the existing sentinel, 15/15 completed assessments received `completedAt`, demo vendor scores matched the migration backfill (0 mismatches), and the backup restored cleanly into a separate database.
- **Trusted proxy:** deployed the new image through Caddy with `TRUSTED_PROXY_COUNT=1`; audit login records resolved the proxy-supplied client IP, spoofed client `X-Forwarded-For` headers did not alter allowlist decisions, an allowlisted API key succeeded, a mismatched-IP key was rejected, and a 2/min key returned `429` with `Retry-After`.
- **Fresh install:** new `v1.9.0-rc.1` image booted on empty PostgreSQL, applied all 47 migrations and seeded roles/settings/frameworks/templates, completed first-run admin setup, and passed the release smoke test.
- **Smoke test:** public and authenticated checks passed against the Docker deployment, including OpenAPI, vendor/assessment APIs, CSV/PDF exports, template export, audit, and 35 repeated media requests without session throttling.
- **Release candidate deployment:** upgraded a live `v1.8.0` deployment to `v1.9.0-rc.1` (47 migrations applied, demo data seeded) behind a reverse proxy with `TRUSTED_PROXY_COUNT=1`; verified HTTP→HTTPS redirect, direct app port not publicly reachable, CSP/security headers, secure session cookies, proxy client-IP audit logging, and 18/18 smoke checks including version/commit, demo data, API-key auth, exports, PDFs, and audit.
- **Release hygiene:** `npm audit`/SBOM checks run; Docker image runtime confirmed `v26.14.0`; image build reported 0 production vulnerabilities after prune.

## ⬆️ Upgrading

Pull the new `v1.9.0` or `latest` image and restart. The Docker image applies migrations automatically on startup.

**Database:** back up before upgrading. This release adds/extends vendor score/assessment tracking data via:

- `20261208124718_assessment_tracking` — adds `assessments.completedAt`, indexes, and backfills completed assessments from `updatedAt`.
- `20261217120000_latest_completed_vendor_score` — recomputes vendor `overallScore` and `lastAssessedAt` from the latest scored `SUBMITTED`/`UNDER_REVIEW`/`COMPLETED` assessment (or clears them when none exist).

**Reverse proxy:** set `TRUSTED_PROXY_COUNT` to the real proxy hop count, or set `CLIENT_IP_HEADER`. Leaving it at 0 makes all clients share one client identity for rate limiting and API-key allowlisting.

**API clients:** review scoped API keys before upgrading:

- Keys used to list vendor assessments or view assessment-derived vendor/dashboard/framework-report data now need `assessments:view`.
- Vendor detail/score omit assessment-derived fields without `assessments:view`; dashboard zeroes/empties assessment/finding metrics without it.
- Vendor framework compliance report requires `assessments:view`.
- API rate limiting is per key (session calls per user), failed API-key attempts use a separate per-IP bucket, media downloads are exempt from the session API limit, and `429` responses include remaining `Retry-After`.
- IP allowlists accept comma/newline-separated entries and are validated/normalised.

**Compose secrets:** `POSTGRES_PASSWORD`, `AUTH_SECRET`, `APP_ENCRYPTION_KEY`, and `CRON_SECRET` remain required; keep `APP_ENCRYPTION_KEY` stable.

## 📝 Notes and known limitations

- Rate limiting is in-memory per process; multi-replica deployments need a shared limiter store before relying on per-instance limits.
- Vendor CSV tags use comma separation and remain lossy for tags containing commas.
- Framework data has no dedicated create/update/export API beyond the existing list/detail/delete and import workflows.
- The API exposes a read/export and vendor/finding/framework write surface; template authoring, user/role admin, responsibility-action management, and Trust Center authoring remain web-UI workflows.
