# Application Security Overview

## Executive Summary

Mitch‑Risk is a white-label, lightweight third party vendor risk management solution built on Next.js 16 (App Router) with TypeScript, Prisma/PostgreSQL, and Auth.js (NextAuth v5). This document provides a detailed security architecture review for security architects, compliance assessors, and penetration testers evaluating the platform for organisational use.

**Overall security posture:** The platform implements strong security fundamentals for its target scale (single-container, self-hosted deployment). Cryptographic primitives are sound (bcrypt 12 rounds, AES-256-GCM, SHA-256 token hashing, timing-safe comparisons). Input validation is comprehensive via zod. RBAC is granular with UI-level enforcement. An external ZAP 2.17.0 penetration test (8 July 2026) found zero exploitable vulnerabilities in the application layer — all 3 High and 7 Medium alerts were false positives from Next.js Server Action / RSC architecture (see Risk Register section 15). The primary hardening opportunities are operational (suppress technology-identifying headers at the reverse proxy).

---

## 1. Application Architecture

| Layer | Technology | Purpose |
|-------|-----------|---------|
| Runtime | Next.js 16 (App Router) | Full-stack framework — Server Components for reads, Server Actions for writes, React Server Components |
| Database | PostgreSQL 17 via Prisma ORM v7 | Relational data with typed queries, migrations, and idempotent seeding |
| Auth | Auth.js (NextAuth v5 beta) | JWT-based stateless sessions with credentials, SSO (Entra ID, Google, generic OIDC), and first-run admin setup |
| File storage | Local disk (interface-abstracted) | Evidence file storage behind `FileStorage` interface (save/read/delete/list); swappable to AWS S3, Azure Blob |
| Email | Nodemailer v9 over SMTP | Provider-agnostic email via React Email templates; supports any SMTP relay (SendGrid, Mailgun, etc.) |
| Encryption | AES-256-GCM (Node `crypto`) | Encrypts SMTP password, SSO client secrets at rest in DB; key derived from `APP_ENCRYPTION_KEY` env var |

---

## 2. Authentication & Session Management

### 2.1 Staff Authentication

Internal users authenticate via email/password credentials or Single Sign-On (SSO). Auth.js v5 manages JWT-based sessions with the following properties:

- **Password hashing:** bcryptjs with **12 salt rounds** (`PASSWORD_SALT_ROUNDS`). All password operations (create, verify, reset) use bcrypt constant-time comparison.
- **Password policy:** Minimum 12 characters enforced at creation and reset. The login schema only validates non-empty (min 1 char) — the 12-char floor is a creation-time guarantee; short passwords are rejected by bcrypt hash mismatch at login regardless.
- **Session strategy:** Stateless JWT (`strategy: "jwt"`). No database session table. JWTs are signed with `AUTH_SECRET` (required env var, validated at boot). Idle expiry is enforced server-side on every request by comparing `users.lastActiveAt` with `sessionTimeoutMinutes` (default 30 min, 0 = unlimited); activity refreshes `lastActiveAt` at most once per minute.
- **First-run setup:** When `countUsers() === 0`, the login page redirects to `/setup`. The first admin is created with a 12+ character password inside a serializable transaction (`createFirstAdmin`), so concurrent submissions cannot create a second admin. After setup, `/setup` returns 404. This ensures no default admin credentials exist.

**SSO (Single Sign-On):**

The platform supports Microsoft Entra ID (OIDC), Google Workspace (OAuth), and any generic OIDC-compliant IdP. Provider configuration — including enable/disable flags, client IDs, and client secrets — is managed entirely via in-app Settings. No SSO credentials are stored in environment variables or config files. Secrets are encrypted at rest with AES-256-GCM.

Key SSO security features:
- **Conditional provider registration:** `buildSsoProviders()` only registers providers if they are enabled in Admin AND have a configured clientId. Disabled providers expose no OAuth/OIDC callback routes.
- **Verified email:** Google and generic OIDC sign-ins require `email_verified: true` before the email is used as an identity. Microsoft Entra ID does not emit that claim, so it is accepted only when `allowedDomain` is configured, and it never auto-links to an existing local account by email; only an existing SSO identity or a domain-provisioned new user can sign in.
- **Domain restriction:** `allowedDomain` restricts SSO to a specific email domain (e.g., `@company.com`). It is enforced in the `signIn` callback and is **required before an unknown identity can be auto-provisioned**.
- **Auto-provisioning:** First SSO login creates a local user only when both `autoProvisionRoleId` and `allowedDomain` are configured. There is no implicit fallback role. Auto-provisioned users get an **empty `passwordHash`**, preventing local-login bypass.
- **SSO-only login + break-glass:** When `disableLocalAuth` is enabled and at least one complete SSO provider is configured, the local login form is hidden **and the credentials provider rejects password sign-in**. The break-glass URL (`/login?breakGlass=<token>`) restores the local form and supplies the one-time token to the credentials callback for that sign-in. Break-glass tokens use 24-byte random hex, bcrypt-hashed in DB, expire 24 hours after generation, are consumed on successful login, and are rate-limited.

### 2.2 Session Security

| Property | Value | Notes |
|----------|-------|-------|
| Session cookie name | `authjs.session-token` | Auth.js default |
| Cookie flags | `httpOnly`, `secure` (in production), `sameSite: "lax"` | Set by Auth.js |
| Trust host | `trustHost: true` | Required for correct cookie/redirect derivation behind a reverse proxy |
| Callback URL | Derived from `APP_URL` or `AUTH_URL` env var | Override for proxied deployments |
| Session timeout | Server-enforced via `users.lastActiveAt` | The session callback rejects a request once the account has been idle for `sessionTimeoutMinutes` (0 = unlimited). Activity refreshes `lastActiveAt` at most once per minute. The JWT cookie itself uses Auth.js's 30-day envelope, but the database check makes it unusable after the idle window. Client-side idle timer provides a 60s countdown warning before sign-out |
| Session revocation | `users.sessionVersion` checked on every request | Deleting the user, disabling the account, or changing the password invalidates every JWT issued before the change. A missing or stale generation clears the session and `getCurrentUser()` returns `null` |
| Sign-out | Session cookie cleared; JWT stays valid until `exp` | Stateless JWTs have no server-side session record, so a copied token remains usable until the configured timeout (default 30 minutes). Force immediate revocation with a password change, account disable, or deletion; keep the session timeout finite |

### 2.3 Password Reset Flow

- Token format is `<id>.<secret>`: a 128-bit random row id plus a 256-bit random secret
- Only the **secret is bcrypt-hashed (12 rounds)** before storage; lookup uses the indexed id, then a constant-time hash comparison
- **1-hour expiry**, single-use (atomically consumed in a transaction)
- Issuing a new token retires every earlier outstanding token, and completing a password change (self-service, admin reset, or reset link) retires every outstanding token and session
- `sendResetEmailAction` returns the same generic message for known and unknown emails (no account enumeration)
- SSO-only accounts (empty `passwordHash`) are skipped for reset issuance
- Rate-limited to 1 request per minute per IP

### 2.4 Strengths & Considerations

**Strengths:**
- bcryptjs 12 rounds for all password hashing
- SSO auto-provisioned users cannot bypass to local auth (empty password hash)
- SSO-only mode is enforced server-side; break-glass provides one-time emergency access
- Password changes, account disable, and account deletion revoke existing JWTs through `sessionVersion`
- Password reset tokens: bcrypt-hashed (12 rounds), single-use, 1-hour TTL, atomic consumption, and retired on new issuance or password change
- No SSO credentials in environment variables
- MFA is enforced at the IdP level — organisations using SSO with an enterprise IdP (Microsoft Entra ID, Google Workspace, any OIDC provider) can configure conditional access / 2FA rules at the IdP; Mitch‑Risk inherits the IdP's full authentication posture

**Considerations:**
- `next-auth` v5 is currently in beta. Monitor the Auth.js release cycle for stable versions and security advisories
- `trustHost: true` is broad. Consider scoping to the `APP_URL` host if deployment topology allows
- No built-in MFA for local accounts — this is acceptable for small-business use; organisations requiring MFA should use SSO with an enterprise IdP (see Strengths above). This was formally reviewed and dismissed as risk-register item M-1

---

## 3. Authorization — Role-Based Access Control (RBAC)

### 3.1 Permission Model

Authorization is **permission-based**, not role-based. Three system roles are seeded by default:

| Role | Description | Permissions |
|------|-------------|-------------|
| **Admin** | Full access (locked, cannot be deleted or edited) | All 23 permissions |
| **Reviewer** | Write + review access | All vendor, assessment, and template CRUD, plus frameworks view/edit and profile view. Cannot manage users, roles, settings, API, or view audit |
| **Viewer** | Read-only | `vendors:view`, `assessments:view`, `templates:view`, `frameworks:view`, `profile:view` |

Admins can create custom roles with any subset of the 23 fine-grained `resource:action` permissions.

### 3.2 Permission Catalog

| Resource | Permissions |
|----------|-------------|
| `vendors` | `view`, `create`, `edit`, `delete` |
| `assessments` | `view`, `create`, `edit`, `review`, `delete` |
| `templates` | `view`, `create`, `edit`, `delete` |
| `frameworks` | `view`, `edit`, `delete` |
| `audit` | `view` |
| `administration` | `users:manage`, `roles:manage`, `settings:manage`, `api:manage`, `webhooks:manage` |

Permission definitions, default role mappings, and helpers live in `lib/permissions.ts`. Guards (`requirePermission`, `hasPermission`) live in `lib/auth.ts`.

### 3.3 Enforcement Layers

1. **Server-side guard:** Every page, Server Action, and API route calls `requirePermission("<key>")` before executing. Unauthorized access returns a redirect to `/dashboard` (pages) or 403 (API routes).
2. **UI gating:** Controls that trigger gated actions are **hidden** (not greyed-out) via server-rendered conditionals. A Viewer sees a clean read-only screen — no write buttons, no redirect-on-click traps.
3. **Navigation + sections:** Sidebar items the user lacks permission for are not rendered. Admin sections and their route/tab parameters are sanitized against the user's allowed permission set.
4. **API key auth:** Programmatic access via API keys grants **scoped permissions** configured at key creation. A key can only be created with permissions the creator already holds; “full access” means the creator’s current permission set, and an empty stored scope grants no permissions. Keys are independent of the creator - deleting or disabling the creating user does not revoke the key.

### 3.4 Strengths & Considerations

**Strengths:**
- Granular 23-key catalog — no blanket "is authenticated" gating
- UI controls hidden, not greyed-out — clean least-privilege experience
- API key independence from creator account
- Last-admin protection prevents admin lockout (cannot delete, demote, or disable the last remaining admin)

**Considerations:**
- Unauthorized page access returns a redirect, not a 403 page. This provides a weaker signal to the user about access denial.

---

## 4. API Security

### 4.1 API Key Architecture

API keys use a **prefix-based lookup + bcrypt verification** pattern:

1. **Key format:** `mrk_<8-hex-chars>.<48-hex-chars>` — 4 bytes of lookup prefix, 24 bytes (192 bits) of cryptographically random secret
2. **Storage:** Keys are bcrypt-hashed (12 rounds) before storage. Only the `keyHash` and `keyPrefix` are persisted
3. **Lookup:** The `keyPrefix` column is indexed for O(1) prefix matching. The 4-byte prefix (16M possible values) provides sufficient entropy to limit collision while enabling efficient indexing
4. **Verification:** The single candidate matching the prefix is bcrypt-compared against the request token. Failed verification returns 401 with no timing signal
5. **Full key exposure:** The full key (`mrk_<prefix>.<secret>`) is shown **only once** at creation, with a copy-to-clipboard button and a "Done" dismiss. After dismissal, only the prefix (e.g., `mrk_a1b2c3d4...`) is shown in the UI

### 4.2 API Key Lifecycle

| Action | Effect |
|--------|--------|
| Create | Generates new key, hashes with bcrypt, stores prefix + hash. Full key shown once |
| Revoke | Sets `disabled: true`. Key is immediately invalid |
| Enable | Re-enables a previously revoked key |
| Delete | Permanently removes the key record |
| Expiry | Optional expiry date (30/90/180/365 days or "Permanent"). Expired keys are rejected |

Key lifecycle events (create, revoke, enable, delete) are audited.

### 4.3 API Authentication Flow

`authenticateRequest()` (`lib/api-auth.ts`) handles all API authentication:

1. **Session first:** Tries Auth.js session cookie. If valid, returns user identity + role permissions
2. **API key fallback:** If `api.enabled` is true, per-IP rate limit → extracts Bearer token → per-prefix rate limit → prefix lookup → bcrypt verify → checks expiry → checks IP allowlist → updates `lastUsedAt`
3. **Authorization:** API keys use their scoped `permissions[]` array - a subset of the creator’s permissions at creation time. “Full access” expands to exactly the creator’s permission set, and an empty stored array grants no permissions. Keys are independent of the creator afterwards - deleting or disabling the creating user does not revoke the key

### 4.4 IP Allowlisting

API keys support optional IP allowlisting via `allowedIps` (newline-separated entries). Supported formats:
- Exact IP: `192.168.1.100` or `2001:db8::1`
- CIDR notation: `10.0.0.0/8` (IPv4) or `2001:db8::/32` (IPv6)
- Multiple entries: one per line

IP resolution uses a trusted-proxy-aware parser (`lib/client-ip.ts`):
1. Checks `CLIENT_IP_HEADER` env var (dedicated header, e.g., Cloudflare's `CF-Connecting-IP`)
2. Falls back to `X-Forwarded-For` with `TRUSTED_PROXY_COUNT`-aware rightmost-hop selection
3. Returns `"unknown"` if nothing resolves; client-supplied headers such as `X-Real-IP` are ignored unless explicitly configured as `CLIENT_IP_HEADER`

### 4.5 API Error Handling

All REST v1 endpoints go through `runApiHandler()` (`lib/api-response.ts`):
- Unexpected errors return a generic `{ error: "Internal error" }` 500 response — **no stack traces or internals leaked**
- Errors are logged server-side to the console
- Validation errors return structured `{ error: "message" }` with specific field-level details

### 4.6 API Auditing

- All API action labels are defined in `lib/db/audit.ts` (56 distinct events)
- API key operations (create, revoke, enable, delete) write audit entries
- API endpoints that modify data write audit entries via the same server actions

### 4.7 Strengths & Considerations

**Strengths:**
- bcrypt-hashed API key storage (12 rounds) — no plaintext keys in DB
- Prefix-based lookup avoids iterating all keys on every request
- Full key shown only once; immediate key rotation after compromise is possible
- Multi-layer API auth: sessions work transparently, keys work independently
- IP allowlisting with CIDR support
- Generic 500 on errors — no data leakage

**Considerations:**
- No API key usage metrics (requests-per-key, failure rate) beyond `lastUsedAt`

---

## 5. Portal (Vendor) Access Security

### 5.1 Token Architecture

Vendors access questionnaires via opaque, expiring tokens — no login or account creation required.

1. **Token generation:** `crypto.randomBytes(32)` → base64url — **256 bits of entropy**
2. **Token storage:** Both `accessToken` (plaintext, for URL construction) and `tokenHash` (SHA-256, for DB lookups) are stored. Tokens are **not** bcrypt-hashed (deliberate design choice: SHA-256 is faster for indexed lookups on the hot path, and tokens are not user-chosen secrets)
3. **Token expiry:** Default 30 days, configurable via `tokenValidityDays` setting
4. **Token revocation:** Sets both `accessToken` and `tokenHash` to null. Immediately blocks access
5. **Token regeneration:** Generates new token + hash, invalidates old. Extended expiry keeps the same token
6. **Portal auth cookie:** After password-gate validation, a `portal-auth` cookie is set: `httpOnly`, `secure`, `sameSite: "lax"`, path-scoped to `/portal/<token>`

### 5.2 Portal Password Gate

An optional password can be set on assessments for an additional layer of access control:
- Password is bcrypt-hashed (12 rounds) as `portalPasswordHash`
- Validation is rate-limited per token (default 5/min, configurable via `portalPasswordAttemptsPerMin`)
- On success, a `portal-auth` cookie is set allowing password-free return visits
- The cookie is compared server-side against the token parameter

### 5.3 Portal State Machine

The portal enforces a strict state machine:

```
SENT → IN_PROGRESS (first save) → SUBMITTED (vendor submits)
                                    ↓
                              UNDER_REVIEW (reviewer makes first decision)
                                    ↓
                              COMPLETED (reviewer finalizes)
                                    ↓ (reopen)
                              UNDER_REVIEW
                                    ↓ (send back to vendor)
                              IN_PROGRESS (vendor can edit again)
```

- **After submission:** Portal is read-only. No further edits, uploads, or comment additions permitted
- **Expired tokens:** "Link expired" message displayed
- **Revoked tokens:** "Link not found" message displayed (same as invalid — no enumeration)
- **Rate limiting:** Page loads, uploads, submissions, and password attempts are all independently rate-limited per IP or per token

### 5.4 Strengths & Considerations

**Strengths:**
- 256-bit token entropy — brute-force infeasible
- SHA-256 hashed in DB (not plaintext-only)
- Immediate revocation (nullifies both plaintext and hash)
- Portal password gate with bcrypt + rate limiting
- Read-only enforcement after submission
- Cookie attributes: httpOnly, secure, sameSite=lax, path-scoped

**Considerations:**
- `accessToken` is stored in plaintext alongside `tokenHash` for URL construction and email templates. The plaintext column is a single-point exfiltration risk if the DB is compromised. Token lookups (`getAssessmentByToken`, `getAssessmentForToken`) use `tokenHash` only, reducing the attack surface compared to plaintext comparisons
- The `portal-auth` cookie value is the token itself (used for comparison). While httpOnly protects from XSS, the token still appears in the cookie store

---

## 6. Cryptographic Controls

### 6.1 Secret Encryption at Rest

Sensitive settings (SMTP password, SSO client secrets) are encrypted at rest using **AES-256-GCM**:

- **Algorithm:** AES-256-GCM (authenticated encryption with associated data)
- **Key derivation:** `APP_ENCRYPTION_KEY` environment variable → SHA-256 hash → 32-byte AES key
- **Initialization vector:** Random 12-byte IV per encryption operation (generated via `crypto.randomBytes`)
- **Authentication tag:** GCM mode provides built-in integrity verification
- **Storage format:** `base64(IV):base64(authTag):base64(ciphertext)` — all three components stored as one DB value

The `APP_ENCRYPTION_KEY` environment variable is required and validated at boot (`z.string().min(32)`).

### 6.2 Graceful Decryption Degradation

If `APP_ENCRYPTION_KEY` changes (making stored secrets undecryptable), the platform **does not crash**. `safeDecryptSecret()` catches decrypt failures, logs the error to the server console, and returns `null`. Callers treat `null` secrets as "not configured" — the app degrades gracefully rather than 500-ing on every page.

### 6.3 Timing-Safe Comparisons

- **Cron secret:** Both inputs are SHA-256 hashed before comparison with `crypto.timingSafeEqual()` on the fixed-length 32-byte digests, eliminating length side-channels
- **Password verification:** `bcrypt.compare()` is inherently constant-time

### 6.4 Hashing Summary

| Use Case | Algorithm | Parameters |
|----------|-----------|-----------|
| User passwords | bcryptjs | 12 rounds |
| API key storage | bcryptjs | 12 rounds |
| Break-glass tokens | bcryptjs | 12 rounds |
| Portal access tokens | SHA-256 | None (single-pass) |
| Password reset tokens | bcryptjs | 12 rounds |
| App encryption key | SHA-256 | Single-pass for key derivation |

### 6.5 Strengths & Considerations

**Strengths:**
- AES-256-GCM with random IVs (authenticated encryption, not just confidentiality)
- Graceful decryption failure — no cascading 500s
- Timing-safe comparisons for high-value secrets (cron)
- bcryptjs consistently at 12 rounds across password, API key, and break-glass operations

**Considerations:**
- Key derivation (SHA-256 single-pass) — while the input (`APP_ENCRYPTION_KEY`) is expected to be a high-entropy random string, HKDF or PBKDF2 would be more formally appropriate for key derivation
- `APP_ENCRYPTION_KEY` is validated for length (≥32 chars) but not entropy. A user could set `"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"` as the key
- No secret rotation mechanism — changing `APP_ENCRYPTION_KEY` makes stored secrets permanently undecryptable. Recovery requires restoring the old key or re-saving secrets

---

## 7. Network & Transport Security

### 7.1 Content Security Policy (CSP)

A **nonce-based, strict-dynamic CSP** is applied via `proxy.ts` only to **document GET requests**. This deliberate scoping ensures Server Action POSTs and RSC payloads are not disrupted by CSP header rewrites.

```
script-src: 'self' 'nonce-<random>' 'strict-dynamic' <cdn> ('unsafe-eval' in dev only)
style-src:  'self' 'unsafe-inline' <cdn>
img-src:    'self' data: blob:
font-src:   'self' data:
connect-src: 'self'
object-src: 'none'
base-uri:   'self'
form-action: 'self'
frame-ancestors: 'none'
```

- Nonce generated via `crypto.randomUUID()` per document request
- `cdn.jsdelivr.net` is allowed in script-src, style-src, img-src, font-src for the Swagger UI CDN at `/docs`
- `'unsafe-inline'` on style-src is required for Tailwind CSS / shadcn/ui runtime styles
- `'unsafe-eval'` is allowed only in development mode (Next.js dev server requirement)
- No `upgrade-insecure-requests` — deliberately omitted per design to support HTTP-accessed self-hosted deployments

### 7.2 Security Headers

Applied to every response via `proxy.ts`:

| Header | Value |
|--------|-------|
| `X-Frame-Options` | `DENY` |
| `Referrer-Policy` | `strict-origin-when-cross-origin` |
| `X-Content-Type-Options` | `nosniff` |
| `Permissions-Policy` | `camera=(), microphone=(), geolocation=(), browsing-topics=()` |

**Not set:**
- `Strict-Transport-Security` (HSTS) — intentionally omitted. The app is designed to run behind a TLS-terminating reverse proxy; adding HSTS at the app layer could break HTTP self-hosted setups. The reverse proxy should set HSTS.

### 7.3 Request Classification

`isDocumentRequest()` determines whether to apply the full CSP:
- Only GET requests qualify
- Excludes requests with `next-action` or `rsc` headers (Server Action POSTs and RSC payloads)
- Requires `Accept: text/html`
- Non-document requests (POSTs, RSC, API fetches) receive security headers only — no CSP mutation

This classification is critical: mutating CSP on Server Action requests breaks action result delivery in production.

### 7.4 Reverse Proxy Support

Client IP resolution (`lib/client-ip.ts`) supports multi-proxy topologies:
- `TRUSTED_PROXY_COUNT` env var controls how many rightmost `X-Forwarded-For` hops are trusted
- `CLIENT_IP_HEADER` env var allows using a dedicated header (e.g., `CF-Connecting-IP`)
- Default `TRUSTED_PROXY_COUNT = 0` means `X-Forwarded-For` is ignored (direct access)
- Auth.js `trustHost: true` + optional `AUTH_URL` override ensure correct origin/cookie derivation behind proxies

### 7.5 Strengths & Considerations

**Strengths:**
- Nonce-based CSP with strict-dynamic (strong script isolation)
- `frame-ancestors: 'none'` (modern clickjacking protection)
- Server Action / RSC detection prevents CSP header corruption
- Trusted-proxy-aware IP resolution for rate limiting and API key allowlisting
- Proxy config documentation in README (Caddy, nginx, Zoraxy, Azure samples)

**Considerations:**
- No HSTS header — deliberately left to the reverse proxy (AGENTS.md design decision). The reverse proxy (Caddy/nginx) should set HSTS for the deployment domain
- `connect-src: 'self'` — any future frontend API calls to external services will require CSP updates
- Nonce uses `randomUUID()` — adequate, but `randomBytes(16)` would more explicitly signal cryptographic intent. `crypto.randomUUID()` does use `getRandomValues` internally, so this is a style preference, not a security gap

---

## 8. Rate Limiting & Abuse Prevention

### 8.1 Implementation

An **in-memory fixed-window rate limiter** (`lib/rate-limit.ts`) with:
- Fixed 60-second windows
- Maximum 100,000 tracked entries (hard limit, rejects when full)
- Per-namespace cap of 5,000 entries
- Periodic sweep of expired entries (every 60s)

This is intentionally per-process/in-memory — correct for the single-container Docker Compose deployment. A shared store (Redis) is required only if horizontally scaled.

### 8.2 Rate Limit Points

All configurable via DB-backed `AssessmentSettings` (Admin → Rate limits / Sign-in pages):

| Limit Key | Default | Applied To |
|-----------|---------|-------------|
| `loginRateLimitPerMin` | 10/min | Login action **and** credentials-callback (independent of the form) |
| `portalPageLoadsPerMin` | 30/min | Portal page loads per IP |
| `portalUploadsPerMin` | 10/min | Portal file uploads per IP |
| `portalSubmitPerMin` | 5/min | Portal submissions per IP |
| `portalPasswordAttemptsPerMin` | 5/min | Portal password attempts per token |
| `passwordResetPerMin` | 1/min | Password reset requests per IP |
| `breakGlassPerMin` | 10/min | Break-glass login attempts per IP |
| `apiDefaultRateLimitPerMin` | 30/min | API key requests (IP-based, then prefix-based) |

### 8.3 Strengths & Considerations

**Strengths:**
- Granular rate limit points across login, portal, API, and recovery paths
- All configurable via DB settings — no redeploy needed to adjust
- Credentials callback is also rate-limited (the actual auth path), not just the form action
- Hard caps (100K global / 5K per namespace) prevent unbounded memory growth
- Over-limit responses are generic (no enumeration signal)

**Considerations:**
- In-memory only — not shared across containers or processes. Acceptable for single-container deployment
- Fixed-window (not sliding) — a burst at window boundaries can achieve 2× rate; acceptable for this threat model
- No exponential backoff or lockout escalation — flat per-minute limits
- No `X-RateLimit-*` response headers for client awareness

---

## 9. File Security

### 9.1 Storage Architecture

File storage is interface-abstracted (`lib/storage/index.ts`) with a local-disk implementation. The interface supports `save`, `read`, `delete`, and `list` operations, making it swappable to S3/MinIO without changing application code.

### 9.2 Path Traversal Prevention

The `resolveKeyPath()` function prevents directory traversal:
1. Resolves the relative storage key against the `storageRoot` base path
2. Checks the resolved path starts with `storageRoot + path.sep`
3. Throws an error if traversal is detected

This is a cross-platform guard (works on both forward-slash and backslash filesystems).

### 9.3 File Serving

Evidence and attachment files are served **only** through an authenticated route (`GET /api/attachments/[attachmentId]`):
- Requires valid Auth.js session
- Requires `ASSESSMENTS_VIEW` permission
- Looks up evidence record by ID (not user-supplied path)
- Reads file via storage interface using `evidence.storageKey` (server-controlled, not user-supplied)
- Sets `X-Content-Type-Options: nosniff`
- Inline display is restricted to a **MIME type allowlist**: PDF, PNG, JPEG, GIF, WebP. All other types are forced to `application/octet-stream` download
- File access is **not** individually audited (logged only at the permission-check level)

### 9.4 File Upload

Portal file uploads are restricted by:
- **Extension allowlist:** Configurable via `FileSettings` (default: `pdf, png, jpg, jpeg, docx, xlsx`)
- **Size limit:** Configurable `maxUploadMb` (default: 20 MB)
- **Magic-byte validation:** File signatures are validated against expected magic bytes for the declared extension — a file renamed from `.exe` to `.pdf` is rejected
- **MIME type validation:** Uploads are checked against a server-side MIME deny-list — script-renderable types (`text/html`, `image/svg+xml`, JavaScript MIME types) are rejected. The extension check is the primary filter; MIME validation is defense-in-depth
- **Drag-and-drop upload:** Vendor attachments and certifications support drag-and-drop upload with inline validation feedback, backed by the same server-side pipeline (extension, size, magic-byte, MIME). The form-based file input fallback remains available

### 9.5 File Lifecycle & Cleanup

- **Record deletion:** Deleting an assessment or vendor deletes associated evidence rows AND their physical storage files (best-effort; a missing file never blocks the DB delete)
- **Replaced uploads:** Uploading new evidence for a question deletes the previous file (row + storage)
- **Orphan sweep:** Cron endpoint sweeps for unreferenced files older than 1 hour (backstop for any missed cleanup)

### 9.6 Strengths & Considerations

**Strengths:**
- Path traversal prevention with cross-platform guard
- File access via evidence ID (not user-supplied paths)
- MIME type allowlist for inline display + MIME deny-list for uploads
- `X-Content-Type-Options: nosniff` on all file responses
- Multi-layer cleanup: record deletion, upload replacement, cron sweep

**Considerations:**
- No virus/malware scanning of uploaded files
- No per-file access audit logging (who accessed which file and when) — formally reviewed and dismissed as risk-register item L-2

### 9.7 Cloud Storage (S3 / Azure Blob)

External cloud storage is supported through the same `FileStorage` interface. A Storage section in Admin lets admins configure AWS S3 or Azure Blob as the storage backend. The provider is selected lazily at runtime — no restart required.

**Provider selection:**
- Default: local disk (`EVIDENCE_STORAGE_PATH` env var)
- Configurable per-provider: S3 (bucket, region, access key ID, secret access key) and Azure (connection string, container name)
- Secrets are encrypted at rest using the same AES-256-GCM pattern as SMTP/SSO credentials
- Falls back to local disk if cloud initialization fails (no data loss, logged to console)

**Strengths:**
- Same `FileStorage` interface for all providers — no application code changes needed to switch
- Dynamic SDK imports (`@aws-sdk/client-s3`, `@azure/storage-blob`) — no bundle bloat for local-only deployments
- Credential fields are write-only (blank submissions preserve existing secrets)
- Graceful degradation on initialization failure

**Considerations:**
- No automatic file migration between providers. Switching storage backends requires manual migration of existing files
- Cloud SDKs are regular dependencies (`@aws-sdk/client-s3`, `@azure/storage-blob`) in `package.json` — installed automatically with `npm install`
- S3 `ListObjectsV2` API calls incur cost during the cron orphan sweep (acceptable for the data volumes of a small-business TPRM tool)
- Cloud credentials stored in the database — a DB compromise could expose them if `APP_ENCRYPTION_KEY` is also compromised

### 9.8 Attachment Model

A polymorphic `Attachment` model (`entityType` + `entityId`) supports file uploads on any entity. Currently used for:
- **VendorCertification** — certificates, audit reports
- **Vendor** — contracts, letters of engagement, scope documents

Attachments are served through `GET /api/attachments/[attachmentId]` with the same security profile as evidence files (authenticated, `nosniff`, MIME allowlist for inline display). Files are stored through the same `FileStorage` interface and deleted on record removal.

---

## 10. Logging, Audit & Monitoring

### 10.1 Audit Log

All state-changing operations are recorded in the `AuditLog` table:

| Field | Description |
|-------|-------------|
| `userId` | The user who performed the action (nullable via SetNull — "Deleted user" on user deletion) |
| `action` | One of 56 distinct action codes (e.g., `LOGIN`, `CREATE_VENDOR`, `REVIEW_DECISION`) |
| `entityType` | The target entity type (e.g., `Assessment`, `Vendor`, `Template`) |
| `entityId` | The target entity ID |
| `meta` | JSON field for additional context (e.g., review decision, note, changed fields) |
| `createdAt` | Timestamp of the event |

### 10.2 Audited Events

The audit covers 56 distinct actions across the following domains:

- **Authentication:** LOGIN
- **Assessments:** create, delete, send, revoke, extend, regenerate, submit, reopen, finalize, review decision, send back to vendor
- **Vendors:** create, update, delete, import
- **Templates:** create, update, delete, publish, unpublish, version, duplicate, import
- **Users:** create, disable, enable, change role, reset password, delete, update profile
- **Settings:** update
- **API Keys:** create, revoke, enable, delete
- **Roles:** create, update, delete, duplicate
- **Certifications:** create, update, delete
- **Frameworks:** import
- **Comments:** add comment
- **Findings:** update status

### 10.3 Audit Log Properties

- **User-preserving deletion:** `AuditLog.userId` is `ON DELETE SET NULL`. Deleting a user preserves their audit entries as "Deleted user"
- **Fire-and-forget:** `logAuditSafe()` wraps `logAudit()` and catches errors — audit logging failures never block the operation being logged. Failures are logged to the server console
- **Retention:** Configurable via `audit.retentionDays` setting (default: 0 = never prune). The cron job prunes entries older than the configured retention period
- **Querying:** Paginated, filterable by action, user, and date range. Available via the Admin → Audit log page (UI) and REST API
- **Export:** CSV export available from the Audit tab

### 10.4 Email Tracking

All email sends (invite, reminder, escalation, clarification, expiry notices, test sends) are logged in the `NotificationLog` table with:
- `status`: `SENT` or `FAILED`
- `errorMessage`: SMTP error if failed (visible in the Email Tracking tab)
- `subject`, `sentTo`, `sentById`, `assessmentId`
- Retry button for failed sends
- Sidebar notification badge surfaces failed emails in the last 24 hours

### 10.5 Strengths & Considerations

**Strengths:**
- Comprehensive event catalog (56 distinct actions)
- User-preserving deletion (SetNull)
- Fire-and-forget logging doesn't block operations
- Configurable retention with cron pruning
- Failed email tracking with retry capability

**Considerations:**
- No read-audit events — viewing a vendor, assessment, or evidence file is not recorded. Formally reviewed and dismissed as risk-register item L-2
- No tamper-proofing — audit logs are regular DB rows without hash-chaining or append-only guarantees. A database-level attacker could modify or delete audit records. Formally reviewed and dismissed as risk-register item L-3
- No SIEM-friendly export format (e.g., NDJSON or CEF/Syslog)
- No cron execution timestamp tracking — there is no record of when the cron last ran, making it hard to detect missed runs

---

## 11. Input Validation & Output Encoding

### 11.1 Validation Strategy

External input is validated comprehensively via **zod** schemas at every boundary:

**Authentication schemas:** Login credentials, password reset, profile update, and first-run admin setup — all zod-validated with appropriate constraints (email format, minimum lengths, confirmation matches)

**Domain schemas:** Vendor creation/update, assessment lifecycle, template construction (sections, questions with all 12 types, conditional logic), certifications, and roles — all validated server-side before persistence

**Settings schemas:** All operational settings (email, SMTP, scoring, scheduling, file limits, appearance, SSO, rate limits) are zod-validated on every save. Settings-stored secrets are validated, encrypted, and never returned to the client

**Portal input:** Answer submissions are validated against `portalAnswerSchema` — assessmentQuestionId, value (union of string/number/boolean/array), and isNotApplicable flag

**API input:** REST API endpoints use `runApiHandler()` with zod-validated request bodies and query parameters

### 11.2 Additional Validation

- **Conditional logic evaluation:** Portal questions are rendered only if their conditional rules evaluate true against the current answer state — preventing hidden questions from being answered or submitted
- **Required field enforcement:** On submission, visible questions with `required: true` must have a non-empty answer. Validation is server-side (not bypassable via client manipulation)
- **Status transition guards:** Assessment status changes are validated server-side — a vendor cannot submit an already-submitted assessment, a reviewer cannot review a not-yet-submitted one
- **Prisma parameterized queries:** All database operations use Prisma's parameterized query builder — no raw SQL injection vectors

### 11.3 Output Encoding

- React/JSX provides automatic XSS protection via HTML escaping
- Email templates rendered via React Email (`@react-email/components`) — components handle HTML encoding
- Template tokens (`{{vendorName}}`, `{{portalUrl}}`, etc.) are replaced in email bodies via simple string replacement. Token values are sourced from the database (vendor names, email addresses), not direct user input

### 11.4 Strengths & Considerations

**Strengths:**
- Comprehensive zod validation at every input boundary
- Server-side required-field and conditional-logic enforcement
- Prisma parameterized queries eliminate SQL injection risk
- Settings validation prevents malformed configuration

**Considerations:**
- Email template token replacement does not HTML-sanitize token values. Since tokens come from DB fields (names, dates), the risk is low, but a compromised DB could inject HTML into outgoing emails

---

## 12. Deployment & Operational Security

### 12.1 Container Security

| Aspect | Current State | Recommendation |
|--------|---------------|----------------|
| Base image | `node:26.14.0-slim` (Debian) | Appropriate - slim variant reduces attack surface |
| Non-root user | `USER node` (non-root) | H-1 fix — directories `/app/.storage/evidence` and `/app/data/uploads` created with `node:node` ownership before user switch |
| Read-only root filesystem | Not configured | Deploying with `read_only: true` would require additional writable volume mounts |
| Resource limits | Configured (1.0 CPU / 1 GB app, 0.5 CPU / 512 MB db) | L-4 fix — env-overridable: `APP_CPU_LIMIT`, `APP_MEMORY_LIMIT`, `DB_CPU_LIMIT`, `DB_MEMORY_LIMIT` |
| Health check | `/api/health` (200 = healthy) | Adequate |
| Exposed port | 3000 (no reverse proxy) | Document requirement for reverse proxy (Caddy/nginx) |

### 12.2 Deployment Constraints

- `CRON_SECRET` is **required in production** — the app refuses to boot without it (enforced at env validation). Build phase is exempted so `next build` runs without runtime secrets
- `TRUSTED_PROXY_COUNT` defaults to `0` (no proxy) — must be set to the actual hop count behind a reverse proxy
- DB credentials in `docker-compose.yml` are development defaults — production deployments must override via the deployment environment. The container does not distinguish between env-file and env-var sources
- Port 3000 is published directly in the provided compose file — production deployments should place a reverse proxy (Caddy, nginx) in front and not publish port 3000 externally

### 12.3 Database

- Prisma migrations are applied on container start (`prisma migrate deploy`) — if a migration fails, the container enters a restart loop
- Password hashes and API key hashes stored in the database — bcrypt provides protection against offline cracking
- Encrypted secrets (SMTP password, SSO client secrets) use AES-256-GCM with the key stored outside the database in the `APP_ENCRYPTION_KEY` environment variable — a DB compromise alone cannot decrypt stored secrets
- Database credentials are passed via environment variables — not stored in application code

### 12.4 Backup Guidance

Backup scripts (`scripts/backup.sh` / `scripts/backup.ps1`) are provided for `pg_dump` operations. The scripts create timestamped `.sql.gz` files and auto-rotate keeping the last 7 backups. Evidence files should be backed up separately from the `EVIDENCE_STORAGE_PATH` volume.

### 12.5 Strengths & Considerations

**Strengths:**
- Multi-stage Docker build for smaller attack surface
- Build secrets are placeholders (not real credentials)
- Enforced `CRON_SECRET` in production
- `APP_ENCRYPTION_KEY` stored outside the DB
- Auto-migration on start (no manual migration step)

**Considerations:**
- No read-only root filesystem — deploying with `read_only: true` would require additional writable volume mounts

---

## 13. Dependency & Supply Chain Security

### 13.1 Key Dependencies

| Dependency | Version | Security Role |
|-----------|---------|---------------|
| `next` | 16.2.10 | Framework |
| `next-auth` | ^5.0.0-beta.31 | Authentication (beta) |
| `bcryptjs` | ^3.0.3 | Password/API key hashing |
| `@prisma/client` | ^7.8.0 | Database ORM |
| `nodemailer` | ^9.0.3 | Email transport |
| `zod` | ^4.4.3 | Input validation |
| `@react-pdf/renderer` | ^4.5.1 | PDF generation |
| `@react-email/components` | ^1.0.12 | Email template rendering |
| `recharts` | ^3.9.1 | Dashboard charts |
| `sonner` | ^2.0.7 | Toast notifications (shadcn/ui) |
| `@tanstack/react-table` | ^8.21.3 | Sortable data tables |
| `@uiw/react-md-editor` | ^4.1.1 | WYSIWYG Markdown editor |
| `react-markdown` | ^10.1.0 | Markdown rendering (portal help text) |
| `marked` | ^18.0.5 | Markdown-to-HTML conversion (email) |

### 13.2 Supply Chain Notes

- `bcryptjs` (pure JavaScript) is used over `bcrypt` (native C++ bindings) — deliberate choice to avoid native compilation issues in CI/CD and container builds. bcryptjs provides equivalent security
- `next-auth` v5 is in beta. Monitor for stable releases and security advisories. The beta API may contain undiscovered vulnerabilities
- `zod` v4 is a major version — verify that breaking changes from v3 are understood and accommodated
- No `npm audit` or Dependabot configuration is visible in the repository. Consider adding automated vulnerability scanning to CI

---

## 14. Data Lifecycle & Privacy

### 14.1 Data at Rest

| Data Type | Storage | Protection |
|-----------|---------|------------|
| Passwords | `User.passwordHash` (DB) | bcryptjs 12 rounds |
| API keys | `ApiKey.keyHash` (DB) | bcryptjs 12 rounds |
| SMTP password | DB Settings | AES-256-GCM encrypted |
| SSO client secrets | DB Settings | AES-256-GCM encrypted |
| Portal tokens | `Assessment.tokenHash` (DB) | SHA-256 hashed |
| Password reset tokens | DB | bcrypt hashed (secret), random id indexed |
| Break-glass tokens | DB Settings | bcryptjs 12 rounds |
| Vendor data | DB | Unencrypted (standard DB access controls) |
| Assessment responses | DB | Unencrypted (standard DB access controls) |
| Uploaded files | Disk (volume) | Unencrypted at rest on disk |

### 14.2 Data Deletion

- Deleting a vendor or assessment deletes all associated records AND physical evidence files (best-effort)
- Deleting a user preserves audit and review history via `SetNull` (displayed as "Deleted user")
- Replacing evidence uploads deletes the previous file
- Cron orphaned-file sweep is a backstop for any missed file cleanup
- Template version deletion re-links child versions to the deleted version's parent — no orphaned history chains

---

## 15. Risk Register

> Updated July 2026 — deep code audit. Items marked ~~strikethrough~~ were dismissed by AGENTS.md design decisions or resolved since the previous review. Previous register items H-3 (CRON_SECRET already in compose) and M-6 (HSTS left to reverse proxy per AGENTS.md) are removed. Updated August 2026 with an external review pass — see the AR-x entries below.

### Critical Severity

| ID | Finding | Impact | Mitigation |
|----|---------|--------|------------|
| C-1 | ~~`copyJson` is not a clone (`lib/json.ts:3-7`) — returns the same object reference, no deep copy~~ | Shared reference mutation in `sendAssessment` / `duplicateTemplate` silently corrupts source template data | **FIXED** — changed to `structuredClone(value)` |
| C-2 | ~~Scoring failure leaves assessment stuck at SUBMITTED (`lib/db/assessments.ts:512-517`) — status update and `scoreAssessment()` not in a transaction~~ | Assessment permanently locked at SUBMITTED with no score, no findings, no vendor aggregate update | **FIXED** — compensating rollback: scoring failure reverts status to previous state |
| C-3 | ~~`bcrypt.hashSync` blocks event loop inside DB transaction (`lib/db/assessments.ts:290`) — synchronous bcrypt (~50ms) while holding open `$transaction`~~ | Blocks all requests during transaction; single-threaded event loop stall | **FIXED** — hash password BEFORE the transaction, pass pre-hashed value in |
| C-4 | ~~Disabled user's session stays valid until JWT expires (`lib/auth.ts:202-219`) — `session` callback never re-checks `user.disabled` flag~~ | Admin disabling a user mid-session has zero effect until re-login or token natural expiry | **FIXED** — session callback now queries `user.disabled` and returns empty permissions if true, and also refreshes stale `roleId` from DB |

### High Severity

| ID | Finding | Impact | Mitigation |
|----|---------|--------|------------|
| H-1 | ~~Container runs as root (`Dockerfile:21`)~~ | Container compromise = host root access | **FIXED** — Added `USER node` in Dockerfile runner stage; created `/app/.storage/evidence` and `/app/data/uploads` directories with `node:node` ownership before switching user |
| H-2 | ~~Hardcoded DB credentials in `docker-compose.yml`~~ | Credential exposure in version control | Dismissed — the compose file carries development defaults. In production, credentials must be overridden via the deployment environment regardless of whether a `.env` file exists. The container does not distinguish between env-file and env-var sources. Anyone deploying to production must already change `DATABASE_URL`, so credentials change naturally with it |
| H-3 | ~~API keys always receive `ALL_PERMISSIONS` without scoping (`lib/api-auth.ts:89-96`)~~ | Key compromise = full platform access. No way to create read-only or scoped keys | **FIXED** — Added `permissions String[]` column to `ApiKey`; `PermissionSelector` component in Admin → API lets admins scope keys to specific permission groups; `authenticateRequest()` reads scoped permissions from the key record (empty = ALL for backward compat); all existing keys migrated to full access; no API route changes required — existing `authResultHasPermission()` gates handle scoping automatically |
| H-4 | ~~N+1 `findFirst` in scoring loop (`lib/db/scoring.ts:110`)~~ | 50+ non-compliant responses = 50+ sequential DB roundtrips | **FIXED** — batched with `tx.finding.findMany` before loop; O(1) Map lookup |
| H-5 | ~~TOCTOU race in `finalizeAssessment` (`lib/db/collaboration.ts:87-109`)~~ | Concurrent request could change a review decision between read and write, allowing premature finalization | **FIXED** — uses `updateMany` with atomic `status: "UNDER_REVIEW"` guard |
| H-6 | ~~`importFrameworkAction` — no transaction between `createFramework` and `createControls` (`lib/actions/frameworks.ts:113-128`)~~ | Controls creation fails → framework persists with zero controls | **FIXED** — wrapped in `prisma.$transaction` with inline `tx.framework.create` + `tx.control.createMany` |
| H-7 | ~~Audit log written AFTER delete (`lib/actions/vendors.ts:89-95`, `lib/actions/users.ts:173-175`)~~ | If logging fails, who deleted the record is lost | **FIXED** — moved `logAudit` to before the delete in both actions |
| H-8 | ~~IDOR in `reviewAction` — `responseId` not cross-checked against `assessmentId` (`lib/actions/collaboration.ts:54-107`)~~ | Attacker passes `assessmentId=A, responseId=B` where B belongs to assessment C; review decision applied to wrong assessment's response | **FIXED** — now looks up response and verifies `response.assessmentId === assessmentId` before proceeding |
| H-9 | ~~IDOR in certification/attachment actions — no ownership verification (`lib/actions/certifications.ts`, `lib/actions/vendors.ts:241-261`)~~ | Any user with `VENDORS_EDIT` could update/delete any vendor's certifications or attachments regardless of ownership | **FIXED** — `saveCertificationAction` verifies cert belongs to vendor; `removeAttachmentAction` resolves entity type and verifies vendor ownership; `removeVendorAttachmentAction` verifies `entityType === "Vendor"` and `entityId === vendorId` |
| H-10 | ~~Missing input validation — `addUserAction` uses manual truthiness checks only (`lib/actions/users.ts:42`)~~ | Invalid emails, 1-character passwords accepted and persisted | **FIXED** — `addUserAction` now uses `userCreateSchema` (zod: email + min 12 char password + non-empty name/roleId); resolves M-5 as well |
| H-11 | ~~RISK_ACCEPTED findings silently deleted on rescore (`lib/db/scoring.ts:78-88`) — reconciliation deletes ALL findings on a response when answer becomes compliant~~ | Reviewer's explicit `RISK_ACCEPTED` finding vanishes on vendor resubmit; finding history silently lost; partial rescore from a single-answer update (not full submit) also triggers this | **FIXED** — `deleteMany` now filters `status: "OPEN"` only; `RISK_ACCEPTED` and `REMEDIATED` findings survive rescore |
| H-12 | ~~Rate limiter per-prefix bypass (`lib/api-auth.ts:65`)~~ | Attacker cycles generated prefixes for unlimited attempts | **FIXED** — added IP-based rate limit (`apikey-ip`) as fallback before the prefix-based check |
| H-13 | ~~Rate limiter FIFO eviction (`lib/rate-limit.ts`)~~ | Attacker floods 50K unique entries to evict all legitimate rate-limit keys | **FIXED** — replaced FIFO eviction with per-namespace 5K cap + global 100K hard limit (reject when full) |
| H-14 | ~~DB record deleted before storage files (`lib/db/assessments.ts:195-196`, `lib/db/vendors.ts:145-158`)~~ | Crash between DB delete and file cleanup → permanently orphaned files with no DB reference to reconnect them | **FIXED** — `deleteAssessment` and `deleteVendor` now delete storage files first, then the DB record |
| H-15 | ~~SSO auto-provisioning race (`lib/auth.ts:246-258`) — `findUnique` then `create` with no unique-constraint catch~~ | Two concurrent SSO sign-ins with same new email both pass the null check; second hits unhandled unique-constraint violation (500 error) | **FIXED** — replaced `findUnique` + `create` with `prisma.user.upsert` (atomic find-or-create) |
| H-16 | ~~Setup page TOCTOU — `countUsers() > 0` check at render + submit (`app/(auth)/setup/actions.ts:17-19`)~~ | Two concurrent first-run requests both pass the check and attempt `createUser`; second throws unhandled unique-constraint violation | **FIXED** — `createUser` wrapped in try/catch handling `Prisma.PrismaClientKnownRequestError` with code `P2002`, returning clean "Setup has already been completed" message |
| H-17 | ~~Stale role assignment in active sessions (`lib/auth.ts:202-219`) — session callback reads `roleId` from JWT set at login only~~ | Changing a user's role mid-session had zero effect until re-login; user retained old-role permissions | **FIXED** — session callback now re-queries `roleId` from DB on every request (alongside C-4 disabled check) |
| H-18 | ~~No server-side session timeout enforcement - JWT has no `exp` claim tied to `sessionTimeoutMinutes`~~ | Sessions persist beyond the configured timeout; client-side idle-timer was cosmetic defense only | **FIXED** - the session callback now compares `users.lastActiveAt` against `sessionTimeoutMinutes` on every request and clears the session once idle; activity refreshes `lastActiveAt` at most once per minute. This replaces the earlier `token.exp` approach, which Auth.js overwrote with the cookie max-age |
| H-19 | ~~`bcrypt.compareSync` on every API request — synchronous CPU-intensive operation on hot path (`lib/api-keys.ts:35-37`, `lib/api-auth.ts:74`)~~ | Burst of API requests blocks event loop for 50-100ms each; creates DoS vector against all users on same process | **FIXED** — `verifyApiKey` and `hashApiKey` changed to async `bcrypt.compare` / `bcrypt.hash`; callers updated (api-auth.ts, settings/actions.ts, tests) |

### Medium Severity

| ID | Finding | Impact | Mitigation |
|----|---------|--------|------------|
| M-1 | ~~No MFA support~~ | Account compromise via credential theft | Dismissed — organisations using SSO with an enterprise IdP (Microsoft Entra ID, Google Workspace, generic OIDC) can enforce MFA via the IdP's own conditional access / authentication policies. Local accounts are for small deployments that may not need MFA; SSO users inherit the IdP's full authentication strength |
| M-2 | ~~No magic-byte validation on file uploads — only MIME type (spoofable) and extension (renameable) checked~~ | Malicious file bypasses both filters by renaming `.exe → .pdf` and setting `Content-Type: application/pdf` | **FIXED** — `validateMagicBytes()` in `lib/upload-validation.ts` checks file signatures for pdf, png, jpg, jpeg, gif, webp, docx, xlsx; wired into all three upload paths (portal, certifications, vendor attachments) + 14 unit tests |
| M-3 | `next-auth` in beta | Undiscovered vulnerabilities in auth framework | **Deferred** — Monitor the Auth.js release cycle for stable versions and security advisories; migrate when available |
| M-4 | In-memory rate limiting not shared across processes (by design for single-container; Redis needed if scaled) | Rate limits bypassed with multi-container deployment | **Accepted (by design)** — Acceptable for single-container; migrate to Redis if scaled horizontally |
| M-5 | ~~Password min-length (12 chars) not enforced at `addUserAction`~~ | Users could be created with 1-char passwords via action | **FIXED** — `addUserAction` now uses `userCreateSchema` with `z.string().min(12)` (resolved with H-10) |
| M-6 | ~~Break-glass token reusable indefinitely, no expiry (`lib/break-glass.ts`)~~ | Once leaked, attacker can re-enable local auth at any time | **FIXED** — 24-hour expiry from creation; single-use (consumed on first successful verification); stored as JSON `{hash, expiresAt, consumed}` in settings |
| M-7 | ~~`timingSafeEqualString` leaks expected-string length (`lib/timing-safe.ts:10`)~~ | Attacker measuring response time can determine `CRON_SECRET` length byte-by-byte | **FIXED** — both inputs are SHA-256 hashed before comparison; constant-time compare on fixed-length 32-byte digests |
| M-8 | ~~Content-Disposition header injection~~ | CRLF injection allows crafting arbitrary HTTP response headers | **FIXED** — vendor name and attachment fileName wrapped in `encodeURIComponent()` |
| M-9 | ~~Page parameter `NaN` propagation~~ | `?page=abc` causes Prisma to receive NaN | **FIXED** — 3 API routes now use `parseInt(..., 10) \|\| 1` |
| M-10 | ~~Unbounded `pageSize` in audit endpoint (`app/api/v1/audit/route.ts:25-27`)~~ | `?pageSize=10000000` fetches millions of rows | **FIXED** — added `Math.min(parsedPageSize, 500)` |
| M-11 | ~~`AUTH_SECRET` minimum length is 1 character (`lib/env.ts:9`)~~ | Auth.js uses this to sign JWT session tokens | **FIXED** — changed to `.min(32)` matching `APP_ENCRYPTION_KEY` |
| M-12 | ~~Delete-user UX: no pre-deletion summary of orphaned relations (`lib/db/users.ts:91-93`)~~ | User deleted with no awareness of what will be orphaned; no opportunity to reassign | **FIXED** — two-phase delete flow: first click fetches `getUserDeletionImpact` (vendors, assessments, findings, reviews, API keys count), second click confirms deletion with a detailed breakdown of exactly what will be orphaned; `getUserDeletionImpactAction` returns `DeletionImpact` type; `ConfirmDialog` now accepts `ReactNode` descriptions |
| M-13 | ~~Portal submission: no maximum answer value length validation~~ | Attacker can submit a 1MB string as a single answer | **FIXED** — `z.string().max(50000)` on portal answer value schema |
| M-14 | ~~Notification counts: `userId` parameter ignored for 3 of 4 queries~~ | API says "for user X" but returns org-wide data | **FIXED** — removed misleading `userId` parameter; all counts are now explicitly org-wide |
| M-15 | ~~`computeTotalScore` returns `0` for all-N/A assessments (`lib/scoring.ts:146-149`)~~ | Callers couldn't distinguish "nothing to score" from "0% compliance" | **FIXED** — returns `null` when `totalMax === 0`; Prisma Float accepts null; dashboard already filters null scores |
| M-16 | ~~Portal password uses bcrypt at 10 rounds (vs 12 elsewhere) — `sendAssessment` passes `10` (`lib/db/assessments.ts:242`)~~ | Slightly weaker brute-force resistance for portal password gate | **FIXED** — bumped to 12 rounds for consistency with user passwords. bcrypt `compare` reads rounds from the hash prefix, so existing 10-round hashes continue to verify correctly (resolves both M-16 and L-1) |
| M-17 | ~~Plaintext `accessToken` stored alongside hashed `tokenHash` in DB~~ | DB compromise exposes plaintext tokens that directly grant portal access | **FIXED** — migrated existing tokens via SQL; removed OR fallback in `getAssessmentByToken` + `getAssessmentForToken`; lookups use `tokenHash` only |
| M-18 | ~~`createRoleAction` re-throws non-P2002 Prisma errors to client (`lib/actions/roles.ts:55`)~~ | Internal table names, constraints leak to client | **FIXED** — returns generic error message instead of re-throwing |
| M-19 | ~~Rate limiter implementation is fixed-window, not sliding-window as documented~~ | Documentation mismatch | **FIXED** — all docs (APPSECURITY.md, AGENTS.md, ARCHITECTURE.md, threat-model.md) updated to "fixed-window" |
| M-20 | ~~`submitAssessment` uses plaintext `accessToken` lookup (`lib/db/assessments.ts`)~~ | Incomplete M-17 fix — portal submission path still queried by plaintext token instead of hashing first. If the DB is compromised, plaintext tokens in the `accessToken` column grant direct portal access without needing to crack SHA-256 hashes. `getAssessmentByToken` and `getAssessmentForToken` were fixed in M-17 to use `tokenHash` lookups, but `submitAssessment` was missed | **FIXED** — changed `where: { accessToken: token }` to `where: { tokenHash: hashToken(token) }` in `submitAssessment`, matching the pattern used by all other token lookup functions |

### Low Severity

| ID | Finding | Impact | Mitigation |
|----|---------|--------|------------|
| L-1 |~~Portal password uses bcrypt 10 rounds (vs 12)~~ | Slightly weaker brute-force resistance | **FIXED** — resolved by M-16 above |
| L-2 | No read-audit events | Cannot determine who viewed sensitive data | Dismissed — not required for the regulatory environments the platform targets (aged care / small business); the existing 44 mutation audit events provide a complete "who changed what" record |
| L-3 | No audit log tamper-proofing | DB-level attacker can modify audit records | Dismissed — if an attacker has direct DB write access the platform is already fully compromised; hash-chaining does not prevent this class of attack |
| L-4 | ~~No container resource limits~~ | DoS via resource exhaustion | **FIXED** — Added `deploy.resources.limits` to `docker-compose.yml` for both `app` (1.0 CPU / 1 GB memory) and `db` (0.5 CPU / 512 MB memory). Limits are env-overridable (`APP_CPU_LIMIT`, `APP_MEMORY_LIMIT`, `DB_CPU_LIMIT`, `DB_MEMORY_LIMIT`) so deployers can tune or disable them |
| L-5 | Key derivation uses single-pass SHA-256 | Non-ideal for PBKDF purposes | Deferred — input is high-entropy random key; acceptable for current threat model |
| L-6 | ~~No IPv6 CIDR support in API key IP allowlisting~~ | IPv6 CIDR restrictions not enforced | **FIXED** — `ipInCidr` rewritten with BigInt arithmetic; supports IPv4 /0–/32 and IPv6 /0–/128 including abbreviated `::` notation; 5 new test cases |
| L-7 | ~~No CSP violation reporting~~ | Cannot detect CSP misconfigurations | **FIXED** — `report-uri /api/csp-report` added to CSP in production; route handler logs violations to server console |
| L-8 | ~~`hasLocalPassword` throws on null `passwordHash` (`lib/db/users.ts:119-121`)~~ | Unexpected exception if function contract is violated | **FIXED** — `(passwordHash ?? "").trim().length > 0` |
| L-9 | ~~`resolveEntityNames` silent catch swallows errors (`lib/db/audit.ts:200`)~~ | Underlying DB or schema issues hidden; debugging made harder | **FIXED** — `console.error` added before `continue` |
| L-10 | ~~`Record<string, unknown>` bypasses Prisma type-safety in `listNotificationLogs` (`lib/db/notifications.ts:104`)~~ | Typo in filter key silently ignored at compile time | **FIXED** — typed as `Prisma.NotificationLogWhereInput` |
| L-11 | ~~Azure connection string suffix (-8 chars) in `_fingerprint` (`lib/storage/index.ts:121`)~~ | Could be serialized in error traces/logs | **FIXED** — now hashes full connection string with SHA-256, uses first 8 hex chars |
| L-12 | ~~`removeAttachmentAction` uses wrong `entityId` for `revalidatePath` when `entityType` is `VendorCertification` (`lib/actions/certifications.ts:180`)~~ | No-op cache invalidation; harmless but incorrect | **FIXED** — resolved by H-9 ownership fix; now correctly resolves vendor ID from certification record |
| L-13 | ~~Missing `Cache-Control: no-store` on auth pages~~ | Browsers/proxies could cache auth pages | **FIXED** — added `export const dynamic = "force-dynamic"` to auth layout for explicit no-cache signal |
| L-14 | `X-Powered-By: Next.js` header leaks technology stack | Facilitates attacker reconnaissance — confirms the framework and narrows attack surface | Add `header / -X-Powered-By` to Caddy/reverse-proxy config to suppress the header |
| L-15 | `Server` header leaks version info on static assets (`_next/static/*`) | Facilitates attacker reconnaissance for server-specific exploits | Suppress via reverse proxy (`header / -Server` in Caddy). Header originates from the reverse proxy (Caddy/nginx), not the app |
| L-16 | ~~No secret rotation mechanism for `APP_ENCRYPTION_KEY`~~ | Changing the encryption key permanently destroys all encrypted secrets (SMTP password, SSO client secrets, cloud storage credentials). Recovery requires restoring the old key or manually re-entering every encrypted secret. There is no warning UI before a key change, no key versioning, and no re-encryption tool | **FIXED** — warnings added to `docker-compose.yml` and deployment docs (`docs/deployment/docker.md`) with safe rotation and recovery procedures. Appropriate for Low severity — the key is an environment variable, not a DB setting that can be toggled in-app |
| L-17 | ~~No cron execution timestamp tracking~~ | Cannot detect missed cron runs. If the system scheduler fails silently (cron daemon stops, network issues, Docker restart), there is no application-level record of when the cron last succeeded. Missed runs mean reminders, escalations, recurring assessments, and orphan sweeps go unexecuted | **FIXED** — cron endpoint now upserts `cron.lastRun` AppSetting with `new Date().toISOString()` after completing all tasks. Admin → Scheduling tab displays "Last cron run: X minutes ago" (or "Never" if the job has never run) |
| L-18 | ~~No API key usage metrics beyond `lastUsedAt`~~ | Cannot detect API key abuse patterns. No request count per key, no failure rate tracking, no per-IP breakdown. A compromised key used for data exfiltration would only show an updated `lastUsedAt` timestamp — indistinguishable from legitimate use | **FIXED** — added `requestCount Int @default(0)` column to `ApiKey` model via Prisma migration; `authenticateRequest()` increments the counter on every successful auth; Admin → API tab displays request count alongside last-used timestamp |

### August 2026 External Review Remediations

Findings from a full-solution audit (security, backend, and UX) conducted August 2026. All four were fixed in the same change.

| ID | Finding | Impact | Mitigation |
|----|---------|--------|------------|
| AR-1 | ~~Portal password gate accepted a cookie echoing the public URL token (`app/portal/[token]/page.tsx`)~~ | Anyone holding the questionnaire link — the exact threat the gate exists for — could set `portal-auth=<token>` manually and bypass bcrypt entirely | **FIXED** — gate now stores `HMAC-SHA256(token, AUTH_SECRET)` (`hashWithSecret` in `lib/crypto.ts`) and compares in constant time via `timingSafeEqualString`; the raw token can never satisfy the check |
| AR-2 | ~~Exported Server Action `generateResponsibilityActions` had no permission check (`lib/actions/certifications.ts`)~~ | Every exported function in a `"use server"` module is an RPC endpoint; any authenticated user (including Viewer) could write customer-responsibility actions against arbitrary vendor/certification IDs | **FIXED** — orchestration moved to the db layer as `applySharedResponsibilityActions()` (`lib/db/customer-responsibility.ts`); the unguarded action was deleted; companion read `getFrameworkOptionsAction` now requires `vendors:view` |
| AR-3 | ~~Brand-logo upload trusted the client-declared MIME type only; SVG was storable and served inline on origin~~ | A scriptable `.svg` renamed to `.png` passed validation, then `/api/brand/logo` served it as `image/svg+xml` inline without `nosniff` — stored XSS executed in the app origin (requires settings-admin, i.e. insider/compromised-admin vector) | **FIXED** — upload enforces an extension allowlist (png/jpg/jpeg/gif/webp, SVG banned) plus server-side magic-byte validation; serving route uses a strict MIME map, returns 404 for unknown/legacy types, and sets `X-Content-Type-Options: nosniff` |
| AR-4 | ~~Cron orphan-file sweep omitted `Attachment.storageKey` from its referenced-key set (`app/api/cron/run/route.ts`)~~ | Live vendor/certification attachments were deleted from storage once older than the 60-minute grace window while their database rows persisted — silent permanent data loss on the first cron run after any upload | **FIXED** — attachment keys are now collected alongside evidence and logo keys; sweep classification extracted into a unit-tested pure helper (`lib/storage/orphan-sweep.ts`); every removed key is logged and returned in the cron response for attributability |
| AR-5 | ~~`CRON_SECRET` had no minimum-length requirement in production (`lib/env.ts`)~~ | A short secret is brute-forceable online despite timing-safe comparison; no rate limiting on failed attempts either | **FIXED** — production now enforces ≥32 characters via `superRefine`; failed secret attempts are throttled at 10/min per IP |
| AR-6 | ~~Proxy matcher excluded `/api/*` from all security headers (`proxy.ts`)~~ | API responses (including file-serving routes) were sent without `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, or `Permissions-Policy`, enabling MIME-type confusion and framing attacks on file-serving endpoints | **FIXED** — proxy matcher now includes `/api/*`; API responses receive the baseline security header set (nosniff, frame-options, referrer-policy, permissions-policy) without CSP, consistent with PT-FP4 design |
| AR-7 | ~~PDF/report generation endpoints had no rate limiting (`assessments/[id]/pdf`, `dashboard/report`, `vendors/[vendorId]/frameworks/[frameworkId]/report`)~~ | Any authenticated user could pin server CPU by repeatedly requesting PDF generation for large assessments | **FIXED** — all three routes enforce a 10 requests/min per-user rate limit via `rateLimit("pdf-report", userId)` |
| AR-8 | ~~Vendor comment action had no rate limit or length cap (`lib/actions/portal.ts`)~~ | An automated vendor could flood the comment system with unlimited-size messages, degrading DB storage and review UX | **FIXED** — comments are capped at 2 000 characters and rate-limited via a configurable `portalCommentPerMin` setting (default 10/min) |
| AR-9 | ~~`/api/docs` served the full OpenAPI spec unauthenticated (`app/api/docs/route.ts`)~~ | Exposed endpoint inventory, parameter shapes, and internal route structure to anonymous probes | **FIXED** — gated behind `authenticateRequest` + `api:manage` permission, matching the Swagger UI page |
| AR-10 | ~~Health endpoint disclosed version/commit/build-time/uptime anonymously (`app/api/health/route.ts`)~~ | Operational detail useful for fingerprinting and vulnerability correlation exposed to unauthenticated probes | **FIXED** — trimmed to `{ status: "ok" }`; Docker healthchecks only need a 200 response |

### December 2026 Strix Rerun Remediations

A combined source and authenticated live Strix review was run against the v1.7.0 line after the initial hardening batches. The fixes below are in the current tree; the table records the controls that now enforce them.

| Area | Control |
|------|---------|
| API keys | `resolveApiKeyPermissions()` only allows a subset of the creator's permissions; “full access” expands to that set; an empty stored scope grants nothing. Per-key throttling is charged only after bcrypt verification. |
| Sessions | `users.sessionVersion` revokes tokens on password change, disable, and delete; `users.lastActiveAt` enforces the configured idle timeout. Sign-out clears the cookie but does not revoke a copied stateless JWT — this is documented as an accepted limitation. |
| SSO | Google/OIDC require `email_verified: true`; Entra requires `allowedDomain` and never auto-links to an existing local account. Auto-provision roles must be a subset of the actor's permissions. SSO-only mode is enforced in the credentials callback with a one-time break-glass token. |
| First-run setup | `createFirstAdmin()` claims the first administrator inside a serializable transaction, preventing a concurrent second admin. |
| Delegation | API-key, role, user, template, attachment, and webhook operations are permission-contained. Webhook management additionally requires `vendors:view` + `assessments:view` because payloads carry that data. |
| Portal | Every portal Server Action shares the password gate; submitted views are gated; the bearer link is rendered only to `assessments:edit`; comments are bound to the token's assessment; saves re-check the editable state and invalidate prior approvals. |
| Exports | All CSV paths (assessment export, REST v1 assessment list, audit page, audit API) use the formula-safe `csvEscape`. |
| Network | Client IP resolution trusts only configured proxy hops or a dedicated header; SSRF checks cover mapped IPv6, DNS resolution sets, and redirects; public trust image routes respect the global enabled switch. |
| Deployment | Docker Compose requires `POSTGRES_PASSWORD`, `AUTH_SECRET`, and `APP_ENCRYPTION_KEY`, and binds PostgreSQL to localhost only. |

**Accepted/documented residual risks:** DNS-rebinding TOCTOU between SSRF validation and the outbound connection; shared `unknown` client identity when no trusted proxy/header is configured (production logs a warning); `settings:manage` being effectively an administrative permission for SSO/SMTP configuration; vendor-defined N/A answers reducing review coverage; last-administrator race and metadata title lookups (Low); JWT replay after normal sign-out.

### Penetration Test False Positives (ZAP 2.17.0 — 8 July 2026)

The following ZAP alerts are false positives introduced by Next.js App Router architecture. ZAP's attack engine targets traditional server-rendered form submissions and does not understand React Server Components (RSC) wire format or Next.js Server Action CSRF protection.

| ID | ZAP Alert | Risk | Targeted Endpoint | Why False Positive |
|----|-----------|------|-------------------|--------------------|
| PT-FP1 | SQL Injection (8 instances) | High | `/forgot-password`, `/login` | ZAP mutated the `$ACTION_1:1` parameter — this is Next.js's RSC action payload boundary marker, not a user-controlled value. Mutating it causes Next.js to reject the Server Action as corrupt (different error response), which ZAP's boolean-blind detector interprets as SQLi. All actual queries use Prisma with parameterized statements — no string concatenation |
| PT-FP2 | Path Traversal (1 instance) | High | `/api/auth/signin/oidc?callbackUrl=` | Auth.js validates `callbackUrl` as a URL for HTTP redirect only; it never performs filesystem access. The attack vector ZAP probed (`/oidc`) has no path traversal semantics — it's a URL path that would fail redirect validation |
| PT-FP3 | Absence of Anti-CSRF Tokens (5 instances) | Medium | `/login`, `/forgot-password` | ZAP looks for traditional CSRF tokens (`__RequestVerificationToken`, `_csrf`, etc.). Next.js Server Actions use built-in CSRF via `$ACTION_KEY` — a cryptographic hash bound to the specific action and session. The `$ACTION_KEY` field in every Server Action form is the CSRF token, but ZAP doesn't recognise it |
| PT-FP4 | CSP Header Not Set (Systemic) | Medium | `mitchtask.mnafranklin.com/*` | By design per AGENTS.md/proxy.ts: CSP is applied only to document GET requests via nonce-based `strict-dynamic`. API routes, RSC payloads, and static assets (`_next/static/*`) intentionally receive no CSP header — CSP on non-document responses is unnecessary and adds overhead |
| PT-FP5 | CSP: style-src unsafe-inline (Systemic) | Medium | `mitchtask.mnafranklin.com/*` | Intentional — Tailwind CSS v4 injects styles dynamically at build/runtime. The app's nonce-based CSP uses `'unsafe-inline'` for style-src as a deliberate design decision (documented). Script-src uses `strict-dynamic` with nonce, not `unsafe-inline` |

---

## 16. Compliance Considerations

### 16.1 ISO 27001

The platform supports ISO 27001:2022 Annex A compliance by:
- Providing the full Annex A control library (93 controls) as seed data
- Mapping assessment questions to controls for automated compliance scoring
- Generating findings for non-compliant answers with control traceability
- Producing vendor risk profiles with domain-level compliance breakdowns
- Maintaining audit logs of all state-changing operations

### 16.2 SOC 2

SOC 2 Trust Services Criteria (51 criteria) are seeded and mapped identically to ISO 27001 controls, enabling dual-framework compliance assessment.

### 16.3 NIST CSF 2.0 & Essential Eight

NIST CSF 2.0 (129 subcategories) and ASD Essential Eight (55 controls with maturity levels) are seeded and available for assessment mapping.

### 16.4 Deployment-Specific Compliance

The platform provides mechanics (controls mapping, scoring, findings, audit trail) but does not provide compliance certification out of the box. Organisational processes (security policies, access reviews, change management) must be implemented independently.

---

## 17. Security Contact & Reporting

This document is maintained as part of the Mitch‑Risk project. Security findings should be reported via the project's issue tracker.

**Last reviewed:** December 2026
**App version:** 1.7.0
