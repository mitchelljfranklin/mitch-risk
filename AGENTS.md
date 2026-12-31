# AGENTS.md

Operating guide for agents and developers working in this repository.

## Project

**Mitch‑Risk** — a white-label, self-hosted third-party vendor risk management tool. Staff build questionnaires, send them via no-login secure links, auto-score responses, map answers to ISO 27001 / SOC 2 / NIST CSF / Essential Eight controls, surface gaps as findings, and track vendor risk over time. REST API is documented at `/docs`.

**Visual reference:** `STYLEGUIDE.md` and `/style-guide`. `UIRevamp.md` is historical, not current guidance. Design principle: **simple and easy to manage** — prefer fewer, connected screens; do not add unplanned features without asking.

## Stack

- **Next.js 16 (App Router) + TypeScript** — Server Components for reads, Server Actions / Route Handlers for writes.
- **PostgreSQL + Prisma 7** — migrations in `prisma/migrations`; generated client at `prisma/generated/prisma/client`.
- **Tailwind CSS v4 + shadcn/ui** — theme via CSS-variable tokens (light + dark).
- **Auth.js (NextAuth v5)** for staff; vendor portal uses opaque, expiring, revocable tokens (no login).
- **Nodemailer + React Email**; **recharts**; **@react-pdf/renderer**; **bcryptjs**; **zod** for all external input.
- **Storage** — local disk / S3 / Azure Blob behind `lib/storage/`. Evidence and attachments only via authenticated or token-scoped portal routes; brand logo and published Trust Center assets have dedicated public routes.
- **Scheduler** — `lib/scheduler.ts`, started from `instrumentation.ts`, 5-minute tick with database lease. Jobs: reminders, escalations, expiry notices, pending scoring rescore, board packs, recurrence, audit/email-log pruning, webhook-trigger pruning, orphan sweep, daily update check. Toggle in Admin → Scheduling (`SCHEDULER_ENABLED=false` disables the process); external trigger at secured `GET /api/cron/run`.
- **Docker Compose** (app + Postgres), reverse proxy for TLS, self-hosted.

## Repository layout and boundaries

```
app/                 Next.js App Router
  (internal)/          authenticated dashboard (admin/, trust-center/, risk-register/, vendors/import/, templates/import/, frameworks/import/)
  (auth)/              login, first-run setup, forgot/reset password
  portal/[token]/      public vendor questionnaire
  trust/               public, published-only Trust Center
  style-guide/         English-only design-system showcase
  api/                 cron, authenticated attachments/evidence, public trust files, REST v1, Swagger
components/          composites; components/ui/ = shadcn primitives + shared primitives
  trust-center/        badges/documents/subprocessors/sections/settings managers
lib/                 cross-cutting logic
  actions/             Server Actions (assessments, auth, certifications, collaboration, customer-responsibility, findings, frameworks, locale, portal, profile, roles, templates, trust-center, users, vendors)
  db/                  typed data-access layer — all Prisma queries live here
    roles.ts             role CRUD + convergeSystemRolePermissions()
    audit.ts             logAudit() + AUDIT_ACTIONS
    scoring.ts           scoring/rescore (row-lock + weights fencing)
    certifications.ts / trust-center.ts  lifecycle and deletion locking
  cron/                scheduler jobs + lock/leases
  schemas/             shared zod schemas + inferred types
  settings/            DB-backed operational settings (schema/accessor/read-write)
  storage/             storage interface + providers + orphan-sweep + keys.ts prefix
  email/               Nodemailer mailer + token replacer
  i18n/                cookie-based locale config/resolver
  pdf/                 PDF runtime + bundled Noto font families
  portal.ts            conditional visibility helpers (including computeVisibleQuestionIds)
  public-fetch.ts      hard outbound HTTPS guard (public targets, DNS pinning, redirects)
  content-disposition.ts  RFC 5987 download headers
  idle-timer-controller.ts / idle-activity.ts  cross-tab idle timeout controller
  sso-constants.ts     client-safe SSO constants
  permissions.ts       PERMISSIONS catalog, SYSTEM_ROLE_DEFINITIONS/NAMES, hasPermission()
  auth.ts              Auth.js config + requirePermission()
  prisma.ts            shared Prisma client
hooks/               useActionFeedback, usePreservedFormSubmit, useActionSheet, useServerTable, ...
emails/              React Email templates
messages/            12 locale catalogs (key + ICU parity enforced by tests)
prisma/              schema.prisma, migrations, seed.ts, seed-demo.ts, seed-data/
scripts/             backup, bump-version.mjs, prepare-standalone.mjs
e2e/                 Playwright specs
docs/                VitePress user docs (auto-deploys to GitHub Pages on master)
proxy.ts             Next 16 proxy: CSP nonce + security headers
instrumentation.ts   boot: converge system role permissions, start scheduler
```

**Boundaries:** UI primitives in `components/ui/`; composites in `components/`; cross-cutting logic in `lib/`; every Prisma query in `lib/db/`; zod schemas in `lib/schemas/`. Search for an existing token/component/helper/schema before adding one.

## Commands

- `npm run dev` — dev server.
- `npm run build` — production build + `scripts/prepare-standalone.mjs` copies `.next/static` and `public/` into `.next/standalone` (required or standalone HTML hydrates nothing).
- `npm run start` — standalone production server (`.next/standalone/server.js`).
- `npm run precheck` — `typecheck && lint && format:check` (CI quality gate).
- `npm run lint` / `npm run typecheck` / `npm run format:check`; `npm run format` runs Prettier (ignores `*.md`, `docs/`, lockfile, generated files).
- `npm run test` — Vitest unit + integration (`lib/**`, `app/**`, `scripts/**`); needs test DB.
- `npx vitest run <path>` — focused test file/suite.
- `npm run test:e2e` — Playwright against production build; `npx playwright test e2e/<spec>.ts` for focused specs.
- `npm run smoke` — HTTP smoke test against a running deployment (`SMOKE_BASE_URL`; see README).
- `npm run db:migrate` / `db:deploy` / `db:seed` / `db:generate` / `db:studio`.
- `npm run docs:dev` / `docs:build` / `docs:preview`.
- `npm run bump -- X.Y.Z` — bumps all 8 version spots. Never hand-edit them; script aborts on mismatch.

## Verification gotchas

- **E2E runs the production build.** `playwright.config.ts` runs `node .next/standalone/server.js`, refuses a `DATABASE_URL` whose database name is not `test` and does not end with `_test` or `-test` (unless `ALLOW_TESTS_ON_THIS_DB=1`), and has `reuseExistingServer: false`. Build first, seed/migrate the test DB, install Chromium (`npx playwright install chromium`), and free port 3000. Playwright reads ambient `DATABASE_URL` (not only `TEST_DATABASE_URL`), pins `APP_URL`/Entra issuer/evidence path, and defaults `CRON_SECRET`; standalone server still needs `AUTH_SECRET` + `APP_ENCRYPTION_KEY` (32+ chars) from `.env` or shell. See README → Testing.
- **E2E rate limits.** `e2e/global-setup.ts` snapshots/raises both `loginRateLimitPerMin` and `portalPageLoadsPerMin` to 1000 and `e2e/global-teardown.ts` restores them. Keep new per-IP limits isolated there too; otherwise fast full runs exhaust `portal-page` before `portal.spec.ts` and show misleading “Link not found”. Use `waitForAppHydrated(page)` from `e2e/helpers.ts` before hydration-sensitive interactions or network route interception.
- **Test-database safety.** Vitest and Playwright only accept database names that are `test` or end with `_test`/`-test` (case-insensitive); any other name requires `ALLOW_TESTS_ON_THIS_DB=1` (loud warning; do not use against dev/prod). `npm run test` swaps `DATABASE_URL` for `TEST_DATABASE_URL` when set. Suites reset/mutate tables; any new integration test writing shared tables (e.g. `app_settings`) must snapshot and restore them — follow `app/(internal)/admin/save-settings.integration.test.ts`. Apply new migrations to both dev and test DBs. Never run schema-less `UPDATE`/`DELETE`; use a script with explicit `WHERE`, parameters, and row counts.
- **Permission keys converge additively at boot.** Editing `PERMISSIONS`/`SYSTEM_ROLE_DEFINITIONS` needs seed convergence and `convergeSystemRolePermissions()` (Admin reset to full catalog, Reviewer/Viewer gain only missing keys, custom roles untouched). Never replace with wholesale `ensureSystemRoles()`, which stomps deliberate Reviewer/Viewer trims.
- **No `loading.tsx` on public routes calling `notFound()`** — a Suspense shell flushes 200 before the 404.
- **Playwright + Radix Select:** `selectOption()` does not update React state; click the combobox, wait for listbox, click `getByRole("option", …)`.
- **Client/server boundary.** `"use client"` files must not import server-only modules (`lib/public-fetch.ts`, `lib/sso-policy.ts`, `lib/prisma.ts`, `node:*`). Use `lib/sso-constants.ts` for client-safe SSO constants; verify with `npm run build`.
- **CI:** `prisma generate` → typecheck → lint → format:check → build → docs:build; separate Vitest and one-worker Playwright jobs migrate + seed test DB; a container job builds the runtime image, asserts npm/npx/corepack are absent, and runs a Trivy scan for fixable HIGH/CRITICAL vulnerabilities. Prettier failures are the most common rejection.
- On Windows, global `format:check` can flag CRLF on untouched files; format changed files explicitly and verify `git diff`.

## Client/Server state patterns

- **Actions consumed by `useActionState` must NOT call `revalidatePath`.** On Node >= 23 it aborts response streaming (pending button/lost toast). Let the consumer call `useActionFeedback` (toast + `router.refresh()`). The consumer must actually call it; discarding state leaves views stale.
- **Actions used as plain form actions or called from API routes/cron** must call `revalidatePath` for affected routes (pass a hidden path segment if shared).
- **Uncontrolled inputs + server validation:** use `usePreservedFormSubmit(action)` on `<form onSubmit={...}>` so failed actions do not wipe typed input. Clear secret fields on successful save (never on error) via refs/action wrapper. See `hooks/use-preserved-form-submit.ts`, admin settings forms, Trust Center editors.
- **Sheet CRUD editors follow the certifications-manager pattern:** `SheetContent className="w-full overflow-y-auto sm:max-w-md"` → `SheetHeader` with `SheetTitle` + `SheetDescription` → form `className="flex flex-1 flex-col gap-4 px-4"` with stable `id` → `SheetFooter className="px-4"` with Save/Cancel wired via `form="…"`. Close on `state?.ok` in `useEffect`.
- **ConfirmDialog needs `formId`** matching the wrapping form’s unique `id` and hidden inputs inside that form; otherwise confirm closes without submitting.
- **Key-based remounting for uncontrolled controls:** change `key` to pick up new defaults (e.g. `components/customer-responsibility-checklist.tsx`).
- Match the nearest existing component; avoid raw `<button>` vs shadcn `Button` drift.

## Docker & deployment gotchas

- On Linux with a Windows-generated lockfile, do not rely on `npm install --production`; copy `node_modules` from `deps` into a `prod-deps` stage, run `npm prune --production --legacy-peer-deps` there, and copy the pruned tree into the runner.
- The runner image is built from a package-manager-free Debian stage with only the Node binary copied in; never reintroduce npm/npx/corepack into the runner. Startup migrations and seeding call `node node_modules/prisma/build/index.js ...` directly.
- Add `--legacy-peer-deps` to every Dockerfile `npm install`/`ci`/`prune` (next-auth beta / nodemailer peer conflicts).
- Keep `public/` tracked (`.gitkeep`) and any explicitly copied directory non-empty.
- Healthchecks use `curl -f`, not `node -e` (dash-based slim image).
- `next-env.d.ts` is gitignored/generated — never commit.
- Prefer GHCR over Docker Hub. Branch protection check must be job name `quality`, not workflow `CI`.

## RBAC — wire access-control in every change

Permission-based, not just authenticated. DB-backed roles hold `resource:action` keys: system Admin (all, locked), Reviewer, Viewer (`*:view` only), plus custom roles. Catalog/defaults in `lib/permissions.ts`; `hasPermission()` there; `requirePermission()` in `lib/auth.ts`.

Every feature must:

1. Define `resource:action` keys in `lib/permissions.ts` (reuse when fitting).
2. Map into `SYSTEM_ROLE_DEFINITIONS` and seed convergence (Admin all; Reviewer/Viewer only intended defaults).
3. Enforce server-side on every action, route handler, and page with `requirePermission` — reads may use `:view`; writes use write/manage key; never gate on `requireUser()` alone.
4. Hide gated UI controls (not just disable) in the server parent with `hasPermission(...)`; keep children permission-agnostic; preserve read-only export/download/comment/review affordances; hide empty containers and fix copy. Sanitize `?tab=`/route params against allowed sections.
5. Test allowed vs denied + default-role key coverage; extend Playwright RBAC specs where practical.

UI hiding is cosmetic; server guard is the real control — both always required.

## Security & data invariants

- **CSP in `proxy.ts`:** nonce-based `strict-dynamic`, applied only to document GETs — never rewrite headers on Server-Action POST/RSC requests. Add new external origins deliberately; scripts allow `'unsafe-eval'`, styles `'unsafe-inline'`. Never add `upgrade-insecure-requests` (breaks HTTP self-host and same-origin actions).
- **REST v1** uses `runApiHandler` + `apiError` (`lib/api-response.ts`); unexpected errors return generic 500, logged server-side.
- **Outbound HTTPS** (webhooks, Trust Center remote images, OIDC) must use `lib/public-fetch.ts` (`resolvePublicHttpsTarget`/`fetchPinnedHttps`/`createPublicHttpsFetch`): public HTTPS only, private/loopback/IPv4-mapped/translated blocking, DNS pinning, redirects rejected. Custom OIDC provider binds `createPublicHttpsFetch()` through Auth.js `customFetch`.
- **Constant-time comparisons** via `lib/timing-safe.ts`. API keys are `mrk_<prefix>.<secret>`: indexed `keyPrefix` + single bcrypt compare; failed auth has per-IP and per-prefix buckets, with cached valid prefixes bypassing the per-IP failed precheck.
- **Rate limiting** (`lib/rate-limit.ts`) is in-memory/per-process; caps evict expired entries first, then least-recently-used non-blocked buckets, preserving active lockouts while any non-blocked bucket exists (if every bucket is blocked, oldest blocked is still evicted to avoid namespace-wide lockout). Horizontal scaling needs shared Redis.
- **Compose has no default secrets:** `POSTGRES_PASSWORD`, `AUTH_SECRET`, `APP_ENCRYPTION_KEY`, `CRON_SECRET` required; DB port loopback only. `CRON_SECRET` required in production (build exempt). `TRUSTED_PROXY_COUNT` must match proxy hops (or `CLIENT_IP_HEADER`) and production refuses to boot without one; Compose defaults to `1`, otherwise all clients share `unknown`.
- **Sessions are DB-checked:** `users.sessionVersion` revokes on password/disable/delete; `users.lastActiveAt` enforces idle timeout. Do not add a token-only expiry mechanism. Cross-tab idle activity sync lives in `lib/idle-timer-controller.ts`/`idle-activity.ts`.
- **Delegation is permission-contained:** API key permissions subset of creator, and API key management (list/toggle/delete) limited to keys whose stored permissions and creator role are subsets of the actor (full-catalog actors manage all); SSO auto-provision role subset of actor (including preserved/locked roles — out-of-scope must be explicitly cleared, never silently preserved); webhook management also requires vendor + assessment view; portal bearer links only `assessments:edit`.
- **SSO linking:** Google/OIDC require verified email; Entra requires `allowedDomain` and never auto-links existing local accounts; first login only provisions new domain-scoped users.
- **First-run admin setup is atomic** (serializable claim). **Update checks** are fixed-host, opt-out, once/day, zod-validated, cached in `updates.*`; never make URL configurable or send instance data.
- **Runtime config lives in DB:** operational settings are DB-backed; env only for bootstrap (`DATABASE_URL`, `AUTH_SECRET`, `APP_ENCRYPTION_KEY`, `CRON_SECRET`, `APP_URL`, `AUTH_URL`, `AUTH_MICROSOFT_ENTRA_ID_ISSUER`, `EVIDENCE_STORAGE_PATH`, `TRUSTED_PROXY_COUNT`, `CLIENT_IP_HEADER`, `SCHEDULER_ENABLED`). Stored secrets AES-256-GCM with `APP_ENCRYPTION_KEY`, never returned to client. Never commit secrets/evidence.
- **Data lifecycle:** deletes remove storage files; replaced uploads delete old files; cron orphan sweep is backstop. Every writer must register in `lib/cron/run-jobs.ts` referenced-key set and write under `mitch-risk/` prefix via `lib/storage/keys.ts`. Deleting users preserves audit/review via `SetNull` — never cascade audit history. Deletion paths lock parent rows before snapshotting attachments (certification → vendor lock; Trust Center document → document row lock) and scoring locks the assessment row inside its transaction with rescore weights fencing.
- **Hidden conditional responses** must be filtered through `computeVisibleQuestionIds` (`lib/portal.ts`) everywhere: scoring, review/finalization/progress, submitted portal, REST detail/CSV, PDF, evidence pack, and compare pages.
- **Audit metadata minimal:** changed field names/safe before-after; secrets/attachments by name; role changes as permission keys; settings saves changed keys only; `LOGIN` stores IP/UA/provider. Never log answers, evidence content, secrets, or setting values.
- **Evidence never via public URL** (authenticated/portal token routes only).
- **OpenAPI:** when API changes, update `lib/openapi.json` (canonical) **and** `docs/public/openapi.json` together. Spec powers `/api/docs` and `/docs`; every endpoint needs summary, description, schemas, errors.

## Conventions

- TypeScript strict; all external input zod-validated; no `any` (use `unknown` + narrowing); type exports/props/returns.
- **No code comments unless requested**; requested comments explain *why*, not *what*.
- Full descriptive names — no single-letter vars (except `i`/`j` loop indices, standard math); predicates for booleans. Small single-responsibility units, guard clauses, no dense one-liners/stacked ternaries; split `.filter().map().sort()` intermediates; `for…of` when mutating/early exit; options objects over boolean traps; match specific errors and rethrow unknown.
- **Styling tokens only** — no hardcoded hex/spacing/radius/font sizes; extend shadcn via `cva` + `cn`.
- Internal pages use `PageHeader` (only `h1`), `SectionCard`, `SettingsSection`, `FilterBar`/`FilterField`; no bare `h1` + `CardHeader`.
- **Colour roles:** fixed RAG palette is data-only (scores/compliance/severity/risk/coverage freshness); semantic tokens (`primary`, `muted`, `success`, `warning`, `info`, `destructive`) for workflow/progress/feedback/actions; metadata neutral (`secondary`/`outline`). Never use RAG for workflow/chrome/buttons/nav. `STYLEGUIDE.md` §7/§10 binding.
- **No copy-paste:** extract repeated markup/logic; reused Prisma queries in `lib/db/`.
- **i18n is cookie-based (`NEXT_LOCALE`)**, no `/[locale]/` routes or next-intl middleware. Server uses `getTranslations`, client `useTranslations`; name translator `translations`, **never `t`**. Every catalog key-identical and valid ICU syntax across 12 locales (tests enforce). Resolution: cookie → org default → `Accept-Language` → `en`. `setLocaleAction` only writes cookie; switcher calls `router.refresh()`.
- Production UI/emails/PDFs are translated across 12 locales; `app/global-error.tsx` stays English. Email templates: only built-in defaults localized (`lib/settings/email-template-defaults.ts`); customized templates sent as written; emails render in org default language. PDFs follow request locale via `getTranslations`/`getFormatter` (do not use `formatDate()` fixed en-GB); bundled Noto families in `lib/pdf/fonts/` — keep `outputFileTracingIncludes` in `next.config.ts`. Arabic sets `dir="rtl"` (best-effort layout). `/style-guide` stays English-only/excluded from catalog localization.
- **Style-guide governance:** token/component/pattern changes update `STYLEGUIDE.md`, `/style-guide`, and relevant tests together.
- Dynamic download headers use `buildContentDisposition` (`lib/content-disposition.ts`) so non-ASCII names get RFC 5987 `filename*` plus safe ASCII fallback.
- Client forms with uncontrolled inputs and `useActionState` use `usePreservedFormSubmit`; secret inputs clear on success.

## Windows / PowerShell tooling notes

- Quote bracketed dynamic-route paths for Prettier/Node (`"app/portal/[token]/page.tsx"`); unquoted globs skip them.
- `Select-String -Path` treats `[...]` as wildcard — use `-LiteralPath`/`Get-Content -LiteralPath` for bracketed paths.
- PowerShell string pipelines can corrupt UTF-8 (e.g. em-dash/arrows) into cp1252 mojibake; never round-trip file text with `Get-Content`/`-replace`/`Set-Content`. Prefer Node scripts with UTF-8 assertions (like `scripts/bump-version.mjs`), or `[IO.File]::ReadAllText`/`WriteAllText` with `UTF8Encoding($false)`. `lib/no-mojibake.test.ts` scans source + root markdown; extend patterns, never bypass. Watch JS replacement `\uXXXX` literal text traps; verify bytes/codepoints and `git diff`.
- Never run schema-less `UPDATE`/`DELETE` against any DB (an unscoped `UPDATE app_settings` once wiped SMTP/branding/org settings). Use scripted, explicit `WHERE`, parameterized, row-count before/after.
- `tsc` parse errors inside `.next/dev/types/routes.d.ts`: delete `.next` and rebuild.
- `npm install` rewrites `package.json`; if `format:check` trips, restore formatting/line endings (`git checkout`/Prettier).

## Workflow

Review-gated batches: work one batch at a time, do not start next until previous reviewed; when done run verification commands, present changes, stop for sign-off. Keep this file accurate.

**Definition of Done — no placeholders:** wired end-to-end (UI ↔ action/route ↔ Prisma ↔ Postgres, real data, no mock arrays); no stubs (`TODO`/`FIXME`, empty/throwing bodies, dead code; labelled empty states fine); clean `lint`/`typecheck`/`build`; tests added/updated (core logic including scoring unit-tested); RBAC-wired; migrations apply fresh with idempotent seeds; manually verified with results recorded.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
