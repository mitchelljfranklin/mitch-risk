# Mitch‑Risk v1.9.1 — Release Notes

*Released 22 December 2026.*

## 🛡️ Security and dependency maintenance release

This patch release clears the open `mysql2` Dependabot security alert, updates dependencies and GitHub Actions, and moves the runtime to Node.js 26.15.0. No new database migrations or application feature changes are included.

## 🔐 Security and dependencies

- Added an npm override for `mysql2` **3.27.0** to replace the vulnerable transitive `3.24.4` pulled in by Prisma. Resolves **GHSA-f763-mv98-7rv9 / CVE-2026-139877** (SQL injection under a MySQL server running with `NO_BACKSLASH_ESCAPES`; Mitch‑Risk is PostgreSQL-only and did not expose the vulnerable path).
- Updated direct dependencies to the latest supported patch/minor versions as of 22 December 2026:
  - Next.js `16.5.3` and `eslint-config-next` `16.5.3`
  - Next Intl `4.17.4`
  - Nodemailer `10.6.10`
  - Radix UI `1.9.1`, `@radix-ui/react-alert-dialog` `1.2.6`, `@radix-ui/react-slot` `1.5.4`
  - Lucide React `1.95.0`
  - Marked `18.4.4`
  - `@aws-sdk/client-s3` `3.1195.0`
  - React Email `6.11.21`
  - `sanitize-html` `2.19.0`
  - `@tanstack/react-table` `9.3.5`
  - `@uiw/react-md-editor` `4.2.7`
  - `tailwind-merge` `3.7.3`, `tw-animate-css` `1.5.0`
  - `tsx` `4.23.16`
  - `@playwright/test` `1.66.1`
  - ESLint `10.17.0`, Prettier `3.10.3`
  - `@types/node` `26.6.12`, `@types/react` `19.3.4`
- Updated the GitHub Actions group: `actions/setup-node` v7.2.0 and `actions/upload-pages-artifact` v5.0.1.
- Updated the npm install-script allowlist for `@swc/core@1.16.32`.
- Refreshed `APPSECURITY.md`, `docs/advanced/sbom.md`, and related docs to match the installed dependency versions and overrides.
- `npm audit --omit=dev` reports **0 vulnerabilities**; Dependabot open alerts report **0**.

## 🟢 Runtime and tooling

- Updated **Node.js to 26.15.0** consistently across the Docker base image, `.nvmrc`, `engines.node`, CI/docs/security workflows, documentation, and SBOM. The Docker publish workflow now verifies the image runtime against `.nvmrc` at 26.15.0.
- Added `waitForAppHydrated` to the Playwright command-palette tests (portfolio, RBAC admin, and i18n) to wait for client hydration before pressing `Ctrl+K`, removing the pre-hydration race.

## 🧪 Validation

- **Peer review:** `mysql2` override PASS; full maintenance diff reviewed with findings fixed and re-reviewed PASS; release diff reviewed PASS.
- **Quality:** `npm run precheck` passed (typecheck, lint 0 errors, Prettier); production build and `npm run docs:build` passed.
- **Unit and integration:** Vitest 159 files / 1,099 tests passed.
- **End-to-end:** Playwright 170 passed / 1 skipped locally; CI e2e passed on PR #79.
- **Runtime:** `node:26.15.0-slim` confirmed `node -v` = `v26.15.0`; the Docker publish workflow verifies the published image runtime against `.nvmrc` and prints its build metadata.
- **Dependency checks:** `npm ls mysql2 --all` shows `3.27.0 overridden`; `npm install-scripts ls --json` reports no unreviewed scripts; `npm audit --omit=dev` 0 vulnerabilities.

## ⬆️ Upgrading

Pull the new `v1.9.1` or `latest` image and restart. There are no new Prisma migrations in this release; existing migrations are applied idempotently on startup.

**Local development:** update Node.js to **26.15.0** (`.nvmrc` and `engines.node` require `>=26.15.0`).

**Compose secrets:** `POSTGRES_PASSWORD`, `AUTH_SECRET`, `APP_ENCRYPTION_KEY`, and `CRON_SECRET` remain required; keep `APP_ENCRYPTION_KEY` stable.

## 📝 Notes and deliberate holds

- **Prisma 8** remains held while it is a release candidate; stay on Prisma 7.10.x until general availability and full migration validation.
- **TypeScript 7** remains deferred while the toolchain supports TypeScript 6; `typescript-eslint` currently requires `<6.1.0`.
- **NextAuth 5** remains on the beta line and **VitePress 2** on the alpha line; monitor for stable releases and security advisories.
- Rate limiting remains in-memory per process; multi-replica deployments need a shared limiter store before relying on per-instance limits.
