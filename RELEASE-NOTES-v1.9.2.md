# Mitch‑Risk v1.9.2 — Release Notes

*Released 27 December 2026.*

## 🛡️ Security and dependency maintenance release

This patch release clears the open `domutils` Dependabot alerts, resolves the remaining dev-tooling audit advisory, updates direct dependencies to the latest supported patch/minor releases, and moves the runtime to Node.js 26.15.1. No new database migrations or application feature changes are included.

## 🔐 Security and dependencies

- Added an npm override for **`domutils` 4.1.2**, replacing both vulnerable installed copies (`4.0.2` under `sanitize-html`/`@types/sanitize-html` → `htmlparser2@12.0.0`, and `3.2.2` under `react-email` → `@react-email/render` → `html-to-text` → `htmlparser2@10.1.0`).
  - Resolves **GHSA-67qx-9g9r-35qr / CVE-2026-145164** (high — nested feed items multiply media objects in `getFeed()`).
  - Resolves **GHSA-qx47-vpjg-465w / CVE-2026-145168** (medium — quadratic `find()`/`findAll()` on deeply nested documents).
  - Also clears the remaining `domutils` advisories reported by `npm audit`: GHSA-42h4-gpjh-8xhf, GHSA-f3vc-4w2g-4762, GHSA-5pwf-qwq7-cwxj, and GHSA-pvqx-4ghw-x6gp.
- Updated the **`postcss-selector-parser`** override to **6.1.6** for dev/build tooling, resolving **GHSA-67xj-gfww-g738** (moderate — quadratic selector parsing CPU exhaustion) via `@tailwindcss/typography`.
- Updated direct dependencies to the latest supported patch/minor releases:
  - `@aws-sdk/client-s3` `3.1197.0`
  - `@radix-ui/react-alert-dialog` `1.2.7`
  - `@radix-ui/react-slot` `1.5.5`
  - `@tanstack/react-table` `9.3.8`
  - `@uiw/react-md-editor` `4.2.8`
  - `lucide-react` `1.96.0`
  - `next-intl` `4.17.5`
  - `nodemailer` `10.6.11` (stayed on the 10.x line; 11.x major is deferred for separate review)
  - `radix-ui` `1.10.0` (also deduplicated nested Radix packages from the individual updates)
  - `react-email` `6.11.23`
- Refreshed `APPSECURITY.md`, `docs/advanced/sbom.md`, and related docs to match installed versions and overrides.
- `npm audit` and `npm audit --omit=dev` report **0 vulnerabilities**.

## 🟢 Runtime and tooling

- Updated **Node.js to 26.15.1** across the Docker base image, `.nvmrc`, `engines.node`, CI/docs/security workflows, documentation, and SBOM. The Docker publish workflow verifies the image runtime against `.nvmrc` at 26.15.1.
- Updated the SBOM Prisma hold wording to reflect that the `prisma` CLI has a separate 8.0.1 release while `@prisma/client` and `@prisma/adapter-pg` remain on 7.10.1.

## 🧪 Validation

- **Peer review:** every individual change (domutils override, postcss-selector-parser override, each direct dependency update, and Node 26.15.1) was independently reviewed and passed; release diff reviewed PASS.
- **Per-change verification:** for each change, `npm run precheck` passed (typecheck, lint 0 errors, Prettier), fresh-database Vitest passed (159 files / 1,099 tests), production build and `npm run docs:build` passed, fresh-database full Playwright passed (170 passed / 1 skipped), and both npm audits reported 0 vulnerabilities.
- **Runtime:** `node:26.15.1-slim` confirmed `node -v` = `v26.15.1`; local Node is `v26.15.1`.
- **Release workflow:** CI quality, tests, and e2e checks run on the release PR; the Docker publish workflow verifies the published image runtime against `.nvmrc` and prints its build metadata.

## ⬆️ Upgrading

Pull the new `v1.9.2` or `latest` image and restart. There are no new Prisma migrations in this release; existing migrations are applied idempotently on startup.

**Local development:** update Node.js to **26.15.1** (`.nvmrc` and `engines.node` require `>=26.15.1`).

**Compose secrets:** `POSTGRES_PASSWORD`, `AUTH_SECRET`, `APP_ENCRYPTION_KEY`, and `CRON_SECRET` remain required; keep `APP_ENCRYPTION_KEY` stable.

## 📝 Notes and deliberate holds

- **Prisma 8** remains deferred: the CLI 8.0.1 release is separate from `@prisma/client` and `@prisma/adapter-pg` (still 7.10.1). Stay on Prisma 7.10.x until matching 8.x client/adapter packages are available and a full schema/client migration has been validated.
- **TypeScript 7** remains deferred while the toolchain supports TypeScript 6; `typescript-eslint` currently requires `<6.1.0`.
- **NextAuth 5** remains on the beta line and **VitePress 2** on the alpha line; monitor for stable releases and security advisories.
- **Nodemailer 11** is a major update deferred for separate review; the 10.x line is current in this release.
- Rate limiting remains in-memory per process; multi-replica deployments need a shared limiter store before relying on per-instance limits.
