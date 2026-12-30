# Security Policy

## Supported versions

Mitch‑Risk is self‑hosted software. Only the latest release on the `master`
branch receives security patches. We do not backport fixes to older tags.

| Version   | Supported          |
| --------- | ------------------ |
| 1.9.x     | :white_check_mark: |
| `master`  | :white_check_mark: |
| < 1.9     | :x:                |

## Reporting a vulnerability

**Do not open a public issue.** Instead, email a detailed report to
**security@mitchrisk.com** (or the maintainer's contact listed in the
repository). Include:

- Steps to reproduce
- Affected version / commit hash
- Potential impact
- Any suggested fix (optional)

We will acknowledge receipt within **72 hours** and aim to publish a fix
within **14 days**, depending on severity. We will credit the reporter
unless you request anonymity.

### What qualifies

- Authentication bypass or privilege escalation
- Injection (SQL, NoSQL, command, template)
- Insecure direct object reference exposing vendor data
- Cryptographic weakness (predictable token, missing auth‑tag check)
- File‑path traversal in evidence storage or attachment serving
- Cross‑site scripting via stored content (questionnaire text, vendor
  answers, evidence filenames)
- Server‑side request forgery via user‑supplied URLs
- Exposure of encrypted secrets (`APP_ENCRYPTION_KEY`, SMTP password,
  OIDC client secrets)

### What does not qualify

- Missing HTTP security headers already covered by deployment (HSTS belongs
  on the reverse proxy; the app sets `X-Frame-Options: DENY` and the other
  baseline headers itself)
- Clickjacking on the vendor portal (the portal has no authenticated
  session — a stolen opaque token is the attack, not clickjacking)
- Self‑XSS (paste‑into‑console attacks)
- Denial‑of‑service via unbounded file upload — rate limiting is
  in‑memory and sized for a single‑container deployment; horizontal
  scaling requires a shared store (Redis), which is documented
- Brute‑force on a single API key — the key has 192 bits of entropy;
  the attack is infeasible

---

## Security model

### Authentication

**Internal staff** authenticate via Auth.js (NextAuth v5) using
credentials bound to a database-backed `User` record. Passwords are
hashed with bcryptjs (12 rounds). Sessions use encrypted JWTs stored in
an HTTP-only, Secure, SameSite=Lax cookie. The server enforces a
configurable idle timeout through `users.lastActiveAt`, and
`users.sessionVersion` revokes every token issued before a password
change, account disable, or deletion. Normal sign-out clears the cookie;
a copied JWT remains usable until it is idle-expired, revoked, or
naturally expires.

**API access** uses Bearer tokens (`mrk_<prefix>.<secret>`):
- The `mrk_` prefix is extracted for a database index lookup; the full
  key is verified with bcryptjs against the stored hash.
- API keys can only be granted permissions the creator already holds;
  “full access” means the creator’s current permission set. Keys can be
  restricted by IP allowlist (single IP or CIDR notation, IPv4 + IPv6).
- Each key has an optional expiry date.
- An in‑app toggle disables API-key authentication; authenticated
  browser-session API calls remain available.
- Request count per key is tracked and surfaced in Admin for
  operational monitoring.

**Vendor portal** access uses opaque, cryptographically random tokens
stored in the `Assessment` record. Tokens have a configurable expiry and
can be revoked, regenerated, or extended by internal staff. No login
or session is created — the token alone gates access. The bearer link is
only rendered to staff holding `assessments:edit`.

### Authorization (RBAC)

Every action is gated by `resource:action` permission keys. Three
system roles ship by default — Admin (all permissions), Reviewer (write
+ review), Viewer (read‑only) — and custom roles can be created with any
subset of permissions.

- Server‑side: `requirePermission()` on every action, route handler, and
  page.
- Client‑side: controls that trigger a gated action are **hidden** (not
  disabled) when the user lacks the permission.
- Navigation: sidebar items and settings tabs are filtered to the user's
  allowed set.

### Encryption at rest

Secrets stored in the database (SMTP password, SSO/OIDC client secrets,
S3 secret access key, Azure Blob connection string, Generic webhook signing
secrets, and the portal token re-display copy) are encrypted with
**AES‑256‑GCM**:
- The key is derived from `APP_ENCRYPTION_KEY` via SHA‑256.
- Each encryption uses a random 12‑byte IV.
- The auth tag is verified on decryption — tampered ciphertext is
  rejected.
- Stored secrets are never returned to the client after creation; a
  Generic webhook signing secret is shown once at creation (or chosen
  there), and API keys are shown once at creation.

### Rate limiting

An in‑memory fixed‑window rate limiter (`lib/rate-limit.ts`) protects:
- Login and break‑glass emergency access
- Password reset requests
- Vendor portal: page loads, autosave, file uploads, and submission
- Trust center: public page loads and document downloads (per IP)
- API key authentication (per IP and per key prefix, with failed attempts
  isolated in per-IP and per-IP+prefix buckets)
- Cron endpoint (requires matching `X-Cron-Secret` header)

The limiter is per‑process and correct for the single‑container Docker
Compose deployment. If scaled horizontally, a shared store (Redis) is
required — this is documented in the deployment guide.

### Evidence file storage

Files are stored behind a pluggable `FileStorage` interface supporting
local disk, AWS S3, and Azure Blob. The active provider is configured
in‑app via the Admin area. Storage credentials are encrypted at rest.

Key security properties:
- **Path‑traversal guard:** `resolveKeyPath()` rejects keys that resolve
  outside the configured storage root via canonical‑path prefix check.
- **No public URLs:** evidence and attachment files are served only
  through authenticated routes (the brand logo is served publicly by
  design). The public trust center serves *only* published
  badge/subprocessor images and published documents via raster‑only,
  rate‑limited routes.
- **Cleanup on delete:** deleting a record removes its associated
  storage files. An orphaned‑file sweep in the cron job is the backstop.
- **MIME validation:** uploads are validated against an extension allowlist
  (default `pdf, png, jpg, jpeg, docx, xlsx`) and a dangerous-MIME deny-list
  (HTML, JS, SVG, PHP, XML, executables, shell scripts), with magic-byte
  sniffing for images and documents.

### Portal tokens

Vendor portal tokens are generated with `crypto.randomBytes` (Node.js
CSPRNG). The database stores a SHA‑256 `tokenHash` for lookup plus an
AES‑256‑GCM-encrypted `accessToken` copy so staff can re-display or
regenerate the link; the raw token is emailed to the vendor. The
password-gate `portal-auth-<hash>` cookie is compared in constant time
(`timingSafeEqual`). The cookie is assessment-scoped and path `/`, with a
keyed HMAC value bound to the token and password hash.

### Cron endpoint

`GET /api/cron/run` requires the `X-Cron-Secret` header matching `CRON_SECRET`. The secret is
compared in constant time. The application **refuses to boot in
production without `CRON_SECRET`** (except during `next build`). The
endpoint is intended for operators only — scheduled jobs run inside the
app by default, so external callers should only be your own scheduling
infrastructure if you have disabled the built-in scheduler.

### Content Security Policy

A strict‑dynamic CSP with nonce is applied via `proxy.ts` (Next.js 16
replacement for middleware) to all document GET requests. The nonce is
per‑request, thread‑safe, and plumbed through the React server
rendering pipeline. No inline `<script>` exists without the nonce.

---

## Deployment security checklist

1. **Set `CRON_SECRET`** to a 64‑character random string.
2. **Set `APP_ENCRYPTION_KEY`** to a 32‑character random string —
   this protects all secrets stored in the database.
3. **Set `AUTH_SECRET`** to at least 32 characters (64+ recommended) for JWT
   signing.
4. **Configure `TRUSTED_PROXY_COUNT`** to match your reverse-proxy
   hop count (or set `CLIENT_IP_HEADER`). Production refuses to boot
   when both are unset; Compose defaults to `1`. Incorrect configuration
   breaks client-IP rate limiting and API-key IP allowlists.
5. **Run behind a reverse proxy** (Caddy/nginx) that handles TLS
   termination and HSTS (the app sets `X-Frame-Options: DENY` and the
   other baseline headers itself).
6. **Rotate secrets on a schedule.** All three secrets
   (`CRON_SECRET`, `APP_ENCRYPTION_KEY`, `AUTH_SECRET`) can be rotated
   with a short maintenance window. See `docs/deployment/docker.md` for
   the safe rotation procedure.
7. **Do not expose port 3000** directly to the internet.
8. **Review the cron schedule** — the cron endpoint performs
   idempotent operations but should not be callable from outside.
