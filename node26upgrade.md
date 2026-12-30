# Node.js 26 LTS Upgrade Plan

Status: **Completed — v1.7.0 released**
Current release: **v1.7.0**
Current runtime: **Node.js 26.14.0** (Active LTS, EOL 2029-04-30)
Target runtime: **Node.js 26.14.0** (Active LTS, EOL 2029-04-30)
Target release: **v1.7.0**
Release: https://github.com/mitchelljfranklin/mitch-risk/releases/tag/v1.7.0
Last updated: **2026-12-03**

---

## 1. Why upgrade now

Node.js 22 is still supported, but it is in **maintenance LTS** and reaches end-of-life on
**30 April 2027**. Node.js 26 became LTS on **28 October 2026** and is supported until
**30 April 2029**, giving the longest runway of the current lines.

| Line | Status | LTS start | Maintenance | End of life |
|---|---|---|---|---|
| 22 | Maintenance LTS | 2024-10-29 | 2025-10-21 | **2027-04-30** |
| 24 | Maintenance LTS | 2025-10-28 | 2026-10-20 | 2028-04-30 |
| 26 | **Active LTS** | 2026-10-28 | 2027-10-20 | **2029-04-30** |

Node 26 is the preferred target because it is the newest LTS and every direct toolchain
dependency already declares support:

| Dependency | Supported Node range |
|---|---|
| Next.js 16.4.6 | `>=20.9.0` |
| Prisma 7.10.1 | `^20.19 \|\| ^22.12 \|\| >=24.0` |
| Vitest 5.1.2 | `^22.12 \|\| ^24 \|\| >=26` |
| ESLint 10.15.0 | `^20.19 \|\| ^22.13 \|\| >=24` |
| Playwright 1.65.1 | `>=20` |

Node 24 remains the fallback if a Linux/native-module issue appears during the Docker gate.

---

## 2. Current readiness

### Completed preparation

- Local development runtime upgraded to **Node 26.14.0 / npm 11.21.3**.
- **`allowScripts`** approvals landed in `package.json` (PR #47) for the five packages
  npm 11 requires.
- Prisma transitive `effect` override landed at **3.22.5** (PR #48).
- `minimatch` override and remaining audit findings landed at **11.0.10** (PR #51).
- v1.6.3 release published with **0 audit vulnerabilities**.
- The stale Node 23 Dependabot PR was closed; the Docker ignore now covers Node majors
  `>=23`.

### Preflight evidence

Run on the v1.6.3 codebase:

| Check | Result |
|---|---|
| Node 26.13.1 + npm 11.20 fresh `npm ci` with `allowScripts` | Passed, no skipped scripts |
| `npm install-scripts ls` | No unreviewed scripts |
| `prisma generate` | Passed |
| Node 26.14.0 + npm 11.21.3 `precheck` | Passed |
| Node 26.14.0 unit/integration tests | **610 passed** |
| Node 26.14.0 production build | Passed |
| Node 26.14.0 Playwright | **75 passed / 1 skipped** |

The Linux Docker build was validated in Phase 2 on `node:26.14.0-slim`: migrations, seed,
server startup, login page, and `/api/health` passed against a disposable PostgreSQL
instance.

### Current pins and holds

- `.nvmrc`: `26.14.0`
- `package.json` `engines.node`: `>=26.14.0`
- Docker base: `node:26.14.0-slim`
- CI/docs/security workflows: `26.14.0`
- `@types/node`: `^26.6.11`
- Dependabot ignores: Prisma major, `@prisma/client` major, TypeScript major

Prisma 8 and TypeScript 7 remain deliberate holds. The Node upgrade does **not** lift them.

---

## 3. Target state

| Item | Target |
|---|---|
| Runtime | Node.js **26.14.0** |
| npm | **11.21.x** |
| Type definitions | `@types/node` **^26.6.11** |
| Release | **v1.7.0** (SemVer minor: runtime support change) |
| Docker base | `node:26.14.0-slim` |
| CI | Node **26.14.0** on all workflows |
| Dependabot | Remove the `@types/node` major ignore and the Docker Node ignore |

Pin the **current patched 26.x** at execution time. If a newer 26.x patch ships before the
branch is cut, use that version consistently in `.nvmrc`, `engines`, Docker, and CI.

---

## 4. Scope of changes

| File | Change |
|---|---|
| `.nvmrc` | `22.23.5` → `26.14.0` |
| `package.json` | `engines.node` → `>=26.14.0`; `@types/node` → `^26.6.11` |
| `package-lock.json` | Refresh root engine metadata and `@types/node` |
| `Dockerfile` | Base image → `node:26.14.0-slim` |
| `.github/workflows/ci.yml` | Two `node-version` entries → `26.14.0` |
| `.github/workflows/docs.yml` | `node-version` → `26.14.0` |
| `.github/workflows/security-audit.yml` | `node-version` → `26.14.0` |
| `.github/workflows/docker-publish.yml` | Assert the published image reports Node 26 |
| `.github/dependabot.yml` | Remove `@types/node` major ignore and Docker `node` ignore |
| `README.md` | Runtime requirement |
| `ARCHITECTURE.md` | Runtime table and Docker diagram |
| `APPSECURITY.md` | Base image reference |
| `docs/advanced/sbom.md` | Runtime row, audit notes, remove the `@types/node` hold, update monitoring note |
| `docs/advanced/threat-model.md` | Node version reference |
| `AGENTS.md` | Docker/Node references |
| `SECURITY.md` | Supported versions to `1.7.x` |
| `RELEASE-NOTES-v1.7.0.md` | Local release notes (gitignored) |

No database migration and no runtime configuration change are expected.

---

## 5. npm 11 install-script policy

npm 11 blocks dependency lifecycle scripts by default. The current `allowScripts` block is:

```json
"allowScripts": {
  "@parcel/watcher@2.6.0": true,
  "@prisma/engines@7.10.1": true,
  "@swc/core@1.16.22": true,
  "esbuild@0.28.2": true,
  "prisma@7.10.1": true
}
```

These pins are version-specific. A dependency update that changes one of these packages
will silently stop its install script until the pin is refreshed.

### Required CI guard

Add this after dependency installation in the `quality` job:

```yaml
- name: Check install-script approvals
  run: npm install-scripts ls --json | jq -e '.allowScripts | length == 0'
```

### Maintenance rule

After a dependency update:

```bash
npm install-scripts ls
npm install-scripts prune --dry-run
npm install-scripts prune
npm install-scripts approve <package>
```

Review the script before approving it. Keep pins version-specific unless a name-only
approval is explicitly justified.

---

## 6. Docker / Linux validation

The application preflight passed on Windows. The Docker gate must prove the same on
Linux, where `@parcel/watcher` may fall back to `node-gyp`.

Steps:

1. Build the image with the new base:
   ```bash
   docker build -t mitch-risk:node26 .
   ```
2. Verify the runtime and app version:
   ```bash
   docker run --rm mitch-risk:node26 node -v
   docker run --rm mitch-risk:node26 node -e "console.log(require('./.next/build-info.json').version)"
   ```
3. Run the image against a disposable Postgres and verify:
   - startup migrations (`prisma migrate deploy`)
   - health endpoint
   - portal login and submission
   - PDF download
   - email preview route

If `@parcel/watcher` fails to build:

- **Preferred:** confirm a prebuilt Linux binary is used; it is only needed by
  `next-intl` tooling and Vite watch mode.
- **Fallback A:** install `python3`, `make`, and `g++` in the deps stage.
- **Fallback B:** record an explicit `allowScripts` denial if the package is not needed at
  runtime and the build plus e2e suite remain green.

Do not add build tools to the runner stage; they belong only in `deps` if required.

---

## 7. Work breakdown

### Phase 0 — Preflight (completed)

- Upgrade local Node to the current 26.x LTS.
- Confirm the application builds and the full test suite passes.
- Identify npm 11 install-script requirements.
- Pre-approve the required scripts in a separate PR.

### Phase 1 — Preparation (completed)

- `allowScripts` field merged (PR #47).
- `effect` and `minimatch` overrides merged.
- v1.6.3 security patch released.
- Dependabot Node 23 PR closed and ignore widened.

### Phase 2 - Runtime switch (completed)

Branch: `chore/node-26` (PR #55)

- [x] Confirm the latest 26.x LTS patch and use it consistently.
- [x] Update `.nvmrc`, `engines`, Dockerfile, and all workflow Node versions.
- [x] Update `@types/node` to `^26.6.11`.
- [x] Remove the `@types/node` and Docker Node Dependabot ignores.
- [x] Add the `install-scripts` CI guard.
- [x] Update runtime documentation and the SBOM.
- [x] Run `npm ci`, `npm install-scripts ls`, `prisma generate`, and `prisma migrate deploy`
      against the test database.
- [x] Run `precheck`, 610 tests, production build, and the Playwright suite.
- [x] Build and run the Docker image on Linux; resolve native-module issues.
- [x] Open the PR and let `quality`, `e2e`, `dependency-review`, and CodeQL pass.
- [x] Review the lockfile diff for npm-version-only churn.

### Phase 3 - Release 1.7.0 (completed)

- [x] `npm run bump -- 1.7.0`.
- [x] Write `RELEASE-NOTES-v1.7.0.md`.
- [x] Update `SECURITY.md` supported versions to `1.7.x`.
- [x] Merge the release PR after the full gate.
- [x] Tag `v1.7.0` and publish the GitHub release.
- [x] Confirm the release workflow publishes `v1.7.0` and `latest`.
- [x] Verify the published image:
      `node -v` = `v26.14.0`, app version = `1.7.0`, and the two tags share digest
      `sha256:f209bd7c998e1e39fbd6750bd970d15d2db8e425fa0fea68c07f80948451cf81`.
- [x] Confirm `npm audit` and `npm audit --omit=dev` remain at 0 vulnerabilities.

### Phase 4 - Post-release cleanup

- [ ] Confirm Dependabot only proposes 26.x patches for Node and `@types/node`.
- [x] Remove obsolete Node 22 references.
- [x] Keep the Prisma 8 and TypeScript 7 holds in place.
- [x] Record the runtime upgrade in the SBOM and architecture docs.

---

## 8. Validation matrix

| Gate | Command / check | Expected |
|---|---|---|
| Fresh install | `npm ci --legacy-peer-deps` on Node 26 | No skipped-script warning |
| Script approvals | `npm install-scripts ls --json \| jq -e '.allowScripts \| length == 0'` | Exit 0 |
| Prisma client | `npx prisma generate` | Generated successfully |
| Migrations | `npx prisma migrate deploy` against test DB | Up to date |
| Static checks | `npm run precheck` | Clean |
| Unit/integration | `npm test` | 610 passed |
| Build | `npm run build` | Success |
| Browser | `npx playwright test` | 75 passed, 1 skipped |
| Audit | `npm audit --audit-level=low` and `--omit=dev` | 0 vulnerabilities |
| Docker | `docker build` + runtime checks | Node 26.14.0, app 1.7.0 |
| CI | `quality`, `e2e`, `dependency-review`, CodeQL | All pass |
| Image | GHCR `v1.7.0` / `latest` | Same digest, runtime verified |

---

## 9. Risks and mitigations

| Risk | Severity | Mitigation |
|---|---|---|
| npm 11 skips Prisma/esbuild/SWC/Parcel scripts | High | `allowScripts` + CI guard + fresh `npm ci` in Docker |
| `@parcel/watcher` needs `node-gyp` on Linux slim | Medium | Docker build gate; add build tools to `deps` only if required; otherwise deny/verify |
| Pinned `allowScripts` entries go stale after updates | Medium | CI guard fails clearly; run `install-scripts prune`/`approve` |
| Prisma engines incompatible with Node 26 | Low | Preflight `prisma generate` passed; run `migrate deploy` in the image |
| Next.js/SWC native binary issue | Low | Preflight build passed; Docker build is the final check |
| npm 11 lockfile churn | Medium | Use `npm ci`; review lockfile diff; avoid unrelated npm upgrades |
| CI check names break with a version matrix | Low | Keep single-version jobs named `quality`/`e2e`; validate 26 on the branch |
| Local/CI/runtime drift | Medium | Pin the same 26.x patch in `.nvmrc`, CI, Docker, and docs |
| Rollback needed after release | Low | No DB migration; revert runtime files and republish the previous image |

---

## 10. Rollback

The upgrade has no database migration and no configuration change, so rollback is a code
and image operation:

1. Revert the runtime-switch commit on `master`.
2. Republish the previous Node 22 image as `latest` if required.
3. Restore `.nvmrc`, `engines`, Dockerfile, CI Node versions, and `@types/node` to 22.x.
4. Keep the v1.7.0 tag and release notes for audit history; publish a follow-up patch if
   the release was already public.

Existing portal links, settings, and data are unaffected.

---

## 11. Release checklist for v1.7.0

- [ ] Node 26.14.0 verified locally, in CI, and in the built image.
- [ ] `allowScripts` CI guard present and green.
- [ ] `npm ci` on Node 26 runs all required scripts.
- [ ] Prisma generate/migrate and the full test suite pass.
- [ ] Docker image runs migrations and serves the app.
- [ ] `npm audit` and `npm audit --omit=dev` report 0.
- [ ] `SECURITY.md` supports `1.7.x`.
- [ ] Release notes list Node 26.14.0, the npm 11 policy, and the upgrade/rollback notes.
- [ ] `v1.7.0` and `latest` images share a digest.
- [ ] Published image reports Node `v26.14.0` and app `1.7.0`.

---

## 12. Timeline

| Milestone | Target |
|---|---|
| Plan approved | 2026-12-03 |
| Phase 2 branch and Docker gate | Week of 2026-12-07 |
| v1.7.0 release | December 2026 |
| Hard deadline (Node 22 EOL) | 2027-04-30 |

The upgrade should be completed well before the Node 22 end-of-life date so there is room
for a rollback or a follow-up patch.

---

## 13. Open decisions

1. **Exact patch version:** use the latest 26.x LTS at branch time (currently 26.14.0).
2. **`allowScripts` policy:** keep version-pinned approvals with the CI guard (recommended)
   rather than name-only approvals.
3. **Docker build tools:** add `python3`/`make`/`g++` to the deps stage only if the Linux
   install proves `@parcel/watcher` needs `node-gyp`.
4. **Release number:** 1.7.0 is recommended because the supported runtime changes; 1.6.4
   would undersell the platform change.
