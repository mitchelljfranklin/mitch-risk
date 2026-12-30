# Application Security Overview

## Executive Summary

Mitch‑Risk is a white-label, lightweight third party vendor risk management solution built on Next.js 16 (App Router) with TypeScript, Prisma/PostgreSQL, and Auth.js (NextAuth v5). This document provides a detailed security architecture review for security architects, compliance assessors, and penetration testers evaluating the platform for organisational use.

**Overall security posture:** The platform implements strong security fundamentals for its target scale (single-container, self-hosted deployment). Cryptographic primitives are sound (bcrypt 12 rounds, AES-256-GCM, SHA-256 token hashing, timing-safe comparisons). Input validation is comprehensive via zod. RBAC is granular with UI-level enforcement. An external ZAP 2.17.0 penetration test (8 July 2026) found zero exploitable vulnerabilities in the application layer - all 3 High and 7 Medium alerts were false positives from Next.js Server Action / RSC architecture (see Risk Register section 15). Since that review, internal deep code audits, an August 2026 external review, and December 2026 Strix source and authenticated live scans were completed. All Critical and High findings from those reviews are remediated; remaining Medium and Low items, including accepted and deferred risks, are recorded in the standardised risk register (section 15). The primary hardening opportunities are operational (suppress technology-identifying headers at the reverse proxy).

---

## 1. Application Architecture

| Layer | Technology | Purpose |
|-------|-----------|---------|
| Runtime | Next.js 16 (App Router) | Full-stack framework — Server Components for reads, Server Actions for writes, React Server Components |
| Database | PostgreSQL 17 via Prisma ORM v7 | Relational data with typed queries, migrations, and idempotent seeding |
| Auth | Auth.js (NextAuth v5 beta) | JWT-based stateless sessions with credentials, SSO (Entra ID, Google, generic OIDC), and first-run admin setup |
| File storage | Local disk (interface-abstracted) | Evidence file storage behind `FileStorage` interface (save/read/delete/list); swappable to AWS S3, Azure Blob |
| Email | Nodemailer v10 over SMTP | Provider-agnostic email via React Email templates; supports any SMTP relay (SendGrid, Mailgun, etc.) |
| Encryption | AES-256-GCM (Node `crypto`) | Encrypts SMTP password, SSO client secrets, cloud storage credentials, webhook signing secrets, and portal token re-display copies at rest in DB; key derived from `APP_ENCRYPTION_KEY` env var |

---

## 2. Authentication & Session Management

### 2.1 Staff Authentication

Internal users authenticate via email/password credentials or Single Sign-On (SSO). Auth.js v5 manages JWT-based sessions with the following properties:

- **Password hashing:** bcryptjs with **12 salt rounds** (`PASSWORD_SALT_ROUNDS`). All password operations (create, verify, reset) use bcrypt constant-time comparison.
- **Password policy:** Minimum 12 characters enforced at creation and reset. New, reset, setup, admin-created and profile-change passwords are capped at 72 UTF-8 bytes to match bcrypt's input limit. The login and current-password verification schemas only validate non-empty (min 1 char) and intentionally allow longer input so pre-existing legacy accounts whose bcrypt hash was created from a >72-byte password can still authenticate and change it; the 12-char floor and 72-byte cap are creation-time guarantees, and short passwords are rejected by bcrypt hash mismatch at login regardless. Legacy >72-byte account holders should change their password (or receive an admin reset) to a compliant value.
- **Session strategy:** Stateless JWT (`strategy: "jwt"`). No database session table. JWTs are signed with `AUTH_SECRET` (required env var, validated at boot). Idle expiry is enforced server-side on every request by comparing `users.lastActiveAt` with `sessionTimeoutMinutes` (default 30 min, 0 = unlimited); activity refreshes `lastActiveAt` at most once per minute. Invalidated/stale sessions clear all user fields (including `image`), scrub identity claims from the token so no PII is re-encoded, and the next session read returns `null` from the JWT callback so Auth.js deletes the cookie.
- **First-run setup:** When `countUsers() === 0`, the login page redirects to `/setup`. The first admin is created with a 12+ character password inside a serializable transaction (`createFirstAdmin`), so concurrent submissions cannot create a second admin. After setup, `/setup` redirects to `/login`. This ensures no default admin credentials exist.

**SSO (Single Sign-On):**

The platform supports Microsoft Entra ID (OIDC), Google Workspace (OAuth), and any generic OIDC-compliant IdP. Provider configuration — including enable/disable flags, client IDs, and client secrets — is managed entirely via in-app Settings. No SSO credentials are stored in environment variables or config files. Secrets are encrypted at rest with AES-256-GCM.

Key SSO security features:
- **Conditional provider registration:** `buildSsoProviders()` only registers providers if they are enabled in Admin, have a configured clientId (and a valid public HTTPS issuer for OIDC, validated syntactically and via public DNS when saved), and have a stored, decryptable client secret. Disabled or incomplete providers are hidden on the login page and expose no OAuth/OIDC callback routes. Saving SSO-only mode requires at least one complete provider, and once saved it remains fail-closed (see below).
- **Verified email:** Google and generic OIDC sign-ins require `email_verified: true` before the email is used as an identity. Microsoft Entra ID does not emit that claim, so it is accepted only when `allowedDomain` is configured. Entra ID and generic OIDC never auto-link to an existing local account by email (the generic OIDC issuer is admin-configurable, so its email claims cannot prove control of an existing account); only an existing linked SSO identity or a domain-provisioned new user can sign in. Google remains the only provider that links by verified email.
- **Domain restriction:** `allowedDomain` restricts SSO to a specific email domain (e.g., `@company.com`). It is enforced in the `signIn` callback and is **required before an unknown identity can be auto-provisioned**.
- **Auto-provisioning:** First SSO login creates a local user only when both `autoProvisionRoleId` and `allowedDomain` are configured. There is no implicit fallback role. Auto-provisioned users get an **empty `passwordHash`**, preventing local-login bypass.
- **SSO-only login + break-glass:** `disableLocalAuth` is fail-closed: when enabled, the local login form is hidden **and the credentials provider rejects password sign-in** even if a provider configuration later becomes incomplete or invalid (a server warning is logged). Saving `disableLocalAuth` requires at least one complete, usable SSO provider. The break-glass URL (`/login#breakGlass=<token>`) restores the local form and supplies the one-time token to the credentials callback for that sign-in; the token is kept in the URL fragment, which browsers do not send to servers or include in access logs/Referer, is read client-side, stripped from the address bar, and submitted via a Server Action POST body. Break-glass tokens use 24-byte random hex, bcrypt-hashed in DB, expire 24 hours after generation, are consumed on successful login, and are rate-limited.

### 2.2 Session Security

| Property | Value | Notes |
|----------|-------|-------|
| Session cookie name | `authjs.session-token` | Auth.js default |
| Cookie flags | `httpOnly`, `secure` (in production), `sameSite: "lax"` | Set by Auth.js |
| Trust host | `trustHost: true` | Required for correct cookie/redirect derivation behind a reverse proxy |
| Callback URL | Derived from `APP_URL` or `AUTH_URL` env var in production; in development Auth.js follows the request host unless `AUTH_URL` is set | Override for proxied deployments |
| Session timeout | Server-enforced via `users.lastActiveAt` | The session callback rejects a request once the account has been idle for `sessionTimeoutMinutes` (0 = unlimited). Activity refreshes `lastActiveAt` at most once per minute. Idle tracking is per-account, not per-session, so activity in one browser session keeps another session for the same account alive; this is an accepted limitation of the stateless-JWT design and would require server-side session records to change. The JWT cookie itself uses Auth.js's 30-day envelope, but the database check makes it unusable after the idle window. Client-side idle timer provides a 60s countdown warning before sign-out |
| Session revocation | `users.sessionVersion` checked on every request | Deleting the user, disabling the account, or changing the password invalidates every JWT issued before the change. Each successful login also rotates `sessionVersion`, so a JWT rejected by idle timeout or left over from sign-out cannot become valid again after a later login (and only the newest login remains active). A missing or stale generation clears the session and `getCurrentUser()` returns `null` |
| Sign-out | Session cookie cleared; JWT stays valid until `exp` | Stateless JWTs have no server-side session record, so a copied token remains usable until the configured timeout (default 30 minutes). Force immediate revocation with a password change, account disable, or deletion; keep the session timeout finite |

### 2.3 Password Reset Flow

- Token format is `<id>.<secret>`: a 128-bit random row id plus a 256-bit random secret
- Only the **secret is bcrypt-hashed (12 rounds)** before storage; lookup uses the indexed id, then a constant-time hash comparison
- Reset links place the token in the URL fragment (`/reset-password#token=<token>`): fragments are not sent to servers or included in access logs/Referer, are read client-side, stripped from the address bar, and submitted to the reset Server Action in the POST body
- **1-hour expiry**, single-use (atomically consumed in a transaction)
- Issuing a new token retires every earlier outstanding token, and completing a password change (self-service, admin reset, or reset link) retires every outstanding token and session
- `sendResetEmailAction` returns the same generic message for known and unknown emails and schedules token issuance and email delivery with Next.js `after()` after the response, so response timing does not await bcrypt or SMTP
- SSO-only accounts (empty `passwordHash`) are skipped for reset issuance
- Rate-limited to `passwordResetPerMin` per email + IP, per target email across rotating IPs (default 1/min each), plus a fixed 10/min per-IP guard

### 2.4 Strengths & Considerations

**Strengths:**
- bcryptjs 12 rounds for all password hashing
- SSO auto-provisioned users cannot bypass to local auth (empty password hash)
- SSO-only mode is enforced server-side; break-glass provides one-time emergency access
- Password changes, account disable, account deletion, and every new login rotate `sessionVersion`, revoking existing JWTs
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
| **Admin** | Full access (locked, cannot be deleted or edited) | All 24 permissions |
| **Reviewer** | Write + review access | All vendor, assessment, template, and framework CRUD plus `profile:view`. Cannot manage users, roles, settings, API, webhooks, or trust center content, or view audit |
| **Viewer** | Read-only | `vendors:view`, `assessments:view`, `templates:view`, `frameworks:view`, `profile:view` |

Admins can create custom roles with any subset of the 24 fine-grained `resource:action` permissions.

### 3.2 Permission Catalog

| Resource | Permissions |
|----------|-------------|
| `vendors` | `view`, `create`, `edit`, `delete` |
| `assessments` | `view`, `create`, `edit`, `review`, `delete` |
| `templates` | `view`, `create`, `edit`, `delete` |
| `frameworks` | `view`, `edit`, `delete` |
| `audit` | `view` |
| `administration` | `users:manage`, `roles:manage`, `settings:manage`, `api:manage`, `webhooks:manage` |
| `trustcenter` | `manage` |
| `profile` | `view` |

Permission definitions, default role mappings, and helpers live in `lib/permissions.ts`. Guards (`requirePermission`, `hasPermission`) live in `lib/auth.ts`.

### 3.3 Enforcement Layers

1. **Server-side guard:** Every page, Server Action, and API route calls `requirePermission("<key>")` before executing. Unauthorized access returns a redirect to `/dashboard` (pages) or 403 (API routes).
2. **UI gating:** Controls that trigger gated actions are **hidden** (not greyed-out) via server-rendered conditionals. A Viewer sees a clean read-only screen — no write buttons, no redirect-on-click traps.
3. **Navigation + sections:** Sidebar items the user lacks permission for are not rendered. Admin sections and their route/tab parameters are sanitized against the user's allowed permission set.
4. **API key auth:** Programmatic access via API keys grants **scoped permissions** configured at key creation. A key can only be created with permissions the creator already holds, effective permissions are intersected with the creator's current role permissions on every request, and an empty stored scope grants no permissions. Keys are rejected while their creator is disabled or deleted; disabling or deleting a user also disables their API keys. API key management is permission-contained: an `api:manage` caller can list or mutate only keys whose stored permissions and creator role permissions are both subsets of their own permissions (full-catalog actors can manage all keys); out-of-scope keys are hidden in the UI and ignored by server actions. The global API enable/disable switch remains an `api:manage` action.

### 3.4 Strengths & Considerations

**Strengths:**
- Granular 24-key catalog — no blanket "is authenticated" gating
- UI controls hidden, not greyed-out — clean least-privilege experience
- API key containment: permissions are bounded by the creator's current role, key management is limited to contained keys (creator role and stored scope within the actor's permissions), and disabling/deleting a user disables their keys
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
| Creator disabled/deleted | All of the creator's active keys are disabled in the same transaction; keys with a disabled or missing creator are also rejected at authentication. Keys stay disabled if the account is re-enabled until individually re-enabled |
| Creator role changed | Effective permissions are intersected with the creator's current role permissions on each request |

Key lifecycle events (create, revoke, enable, delete) are audited.

### 4.3 API Authentication Flow

`authenticateRequest()` (`lib/api-auth.ts`) handles all API authentication:

1. **Session first:** Tries Auth.js session cookie. If valid, applies the per-user session API rate limit and returns user identity + role permissions. A present session cookie takes precedence over a Bearer token.
2. **API key fallback:** Extracts the Bearer token (capped at 256 characters); malformed/oversized tokens and failed-attempt prechecks use a cached default rate limit (30-second TTL, 30/min fallback) with no database read before rejection. For a well-formed token, checks the per-IP and per-IP+prefix failed-attempt prechecks; a prefix with a cached valid key limit skips the general per-IP precheck so a shared IP cannot lock out a valid key, and uses a separate per-IP cached-prefix failure bucket (shared across all cached prefixes) to bound wrong-secret bcrypt work. Then checks `api.enabled`; when disabled, well-formed attempts count toward the failed buckets and are rate-limited before returning unauthenticated. When enabled, performs prefix lookup → bcrypt verify → checks expiry → checks IP allowlist → requires an existing, active creator → intersects the key's stored permissions with the creator's current role permissions → applies the per-prefix rate limit (`rateLimitPerMin`, cached by prefix after first successful verification, or the default) → updates `lastUsedAt` and increments `requestCount`. Failed authentication increments the per-IP, per-IP+prefix, and (for cached prefixes) per-IP cached-prefix failure buckets, and any bucket reaching its limit returns a 429. Disabling or deleting a user also disables their keys in the same transaction.
3. **Authorization:** API keys use their scoped `permissions[]` array intersected with the creator's current role permissions on every request. “Full access” expands to exactly the creator’s permission set at creation, and an empty stored array grants no permissions. Keys stop authenticating if the creator is disabled or deleted.

### 4.4 IP Allowlisting

API keys support optional IP allowlisting via `allowedIps` (comma- or newline-separated entries, normalized and validated on creation). Supported formats:
- Exact IP: `192.168.1.100` or `2001:db8::1`
- CIDR notation: `10.0.0.0/8` (IPv4) or `2001:db8::/32` (IPv6)
- Multiple entries: separated by commas and/or whitespace/newlines
- IPv6 addresses are canonicalized before comparison, including compressed forms and embedded IPv4 notation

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

- All API action labels are defined in `lib/db/audit.ts` (`AUDIT_ACTIONS`)
- API key operations (create, revoke, enable, delete) write audit entries
- REST v1 writes (vendor create/update/delete, imports, finding status, framework delete) write audit entries tagged `via: "api"` with the API key id in metadata

### 4.7 Strengths & Considerations

**Strengths:**
- bcrypt-hashed API key storage (12 rounds) — no plaintext keys in DB
- Prefix-based lookup avoids iterating all keys on every request
- Full key shown only once; immediate key rotation after compromise is possible
- Multi-layer API auth: sessions work transparently, keys use Bearer tokens with creator-contained permissions
- IP allowlisting with CIDR support
- Generic 500 on errors — no data leakage

**Considerations:**
- No API key usage metrics (requests-per-key, failure rate) beyond `lastUsedAt`

---

## 5. Portal (Vendor) Access Security

### 5.1 Token Architecture

Vendors access questionnaires via opaque, expiring tokens — no login or account creation required.

1. **Token generation:** `crypto.randomBytes(32)` → base64url — **256 bits of entropy**
2. **Token storage:** `tokenHash` (SHA-256, for DB lookups) is the lookup key; `accessToken` is retained only so staff can re-copy the portal link and is **AES-256-GCM encrypted at rest** with `APP_ENCRYPTION_KEY`. Tokens are **not** bcrypt-hashed (deliberate design choice: SHA-256 is faster for indexed lookups on the hot path, and tokens are not user-chosen secrets)
3. **Token expiry:** Default 30 days, configurable via `tokenValidityDays` setting
4. **Token revocation:** Sets both `accessToken` and `tokenHash` to null. Immediately blocks access
5. **Token regeneration:** Generates new token + hash, invalidates old. Extended expiry keeps the same token
6. **Portal auth cookie:** After password-gate validation, an assessment-scoped `portal-auth-<16-hex-token-hmac>` cookie is set: `httpOnly`, `secure`, `sameSite: "lax"`, `path: "/"`. The name and value are keyed HMACs derived from `AUTH_SECRET`; the value is bound to the token and current password hash

### 5.2 Portal Password Gate

An optional password can be set on assessments for an additional layer of access control:
- Password is bcrypt-hashed (12 rounds) as `portalPasswordHash`
- Validation is rate-limited per client IP, per (client IP, assessment), and per assessment (default 5/min for client/IP/link buckets; the shared assessment-wide ceiling is 10× that limit, configurable via `portalPasswordAttemptsPerMin`) so one IP cannot exhaust the shared bucket and lock out legitimate vendors
- Portal save, submit, comment, and evidence-removal Server Actions apply an IP-keyed pre-auth rate limit before token lookup, then retain per-assessment limits after authorization
- On success, an assessment-scoped `portal-auth-<hash>` cookie is set allowing password-free return visits, including portal evidence file routes
- The cookie value is compared server-side in constant time against a keyed HMAC of the token and current password hash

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
- Immediate revocation (nullifies both the encrypted token and the hash)
- Portal password gate with bcrypt + rate limiting
- Read-only enforcement after submission
- Cookie attributes: httpOnly, secure, sameSite=lax, `Path=/` with an assessment-scoped cookie name

**Considerations:**
- `accessToken` is encrypted at rest (AES-256-GCM) and decrypted only server-side when building a portal URL or email. A DB copy yields ciphertext, not usable links; token lookups (`getAssessmentByToken`, `getAssessmentForToken`) use `tokenHash` only. Legacy plaintext values are encrypted on boot
- The `portal-auth-<hash>` cookie value is a keyed HMAC bound to the token and current password hash, not the raw token. While httpOnly protects from XSS, changing the password invalidates existing gate cookies

---

## 6. Cryptographic Controls

### 6.1 Secret Encryption at Rest

Sensitive settings (SMTP password, SSO client secrets, cloud storage credentials, Generic webhook signing secrets, and portal token re-display copies) are encrypted at rest using **AES-256-GCM**:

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

Public CSP violation reports at `/api/csp-report` are rate-limited per client IP (30/min), capped at 16 KB, and logged fields are sanitized (control characters stripped) and truncated.

A **nonce-based, strict-dynamic CSP** is applied via `proxy.ts` only to **document GET requests**. This deliberate scoping ensures Server Action POSTs and RSC payloads are not disrupted by CSP header rewrites.

```
script-src: 'self' 'nonce-<random>' 'strict-dynamic' <cdn> 'unsafe-eval'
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
- `'unsafe-eval'` is included in `script-src` because Next.js RSC and charting libraries require it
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

### 7.6 Outbound Update Check

Admin -> Health can check the public GitHub release feed for a newer stable release. The request is deliberately constrained:

- Fixed URL: `https://api.github.com/repos/mitchelljfranklin/mitch-risk/releases/latest`
- No configurable URL and no instance identifier, hostname, user count, or telemetry is sent
- 5-second timeout, redirects refused, JSON validated with zod, prereleases ignored
- Result cached in `app_settings` (`updates.*`) for 24 hours
- Scheduled at most once per day when enabled; a manual "Check now" bypasses the cache
- Automatic checks can be disabled in Admin -> Health

The check only links to the public release notes. It never downloads or installs an update.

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
- Maximum 100,000 tracked entries; at the cap it evicts an expired entry first, otherwise the least-recently-used non-blocked entry (count below limit), preserving active lockout buckets while any non-blocked bucket exists in scope
- Per-namespace cap of 5,000 entries with the same expired-first, non-blocked-first LRU eviction behavior. If every bucket in scope is blocked, the least-recently-used blocked bucket is still evicted to avoid a fail-closed namespace-wide lockout (accepted trade-off H-13/M-35); under that extreme saturation an active lockout bucket can still be evicted
- Periodic sweep of expired entries (every 60s)

This is intentionally per-process/in-memory — correct for the single-container Docker Compose deployment. A shared store (Redis) is required only if horizontally scaled.

### 8.2 Rate Limit Points

Configurable via DB-backed settings across Admin → Rate limits, Admin → Sign-in, and per-key settings in Admin → API:

| Limit Key | Default | Applied To |
|-----------|---------|-------------|
| `loginRateLimitPerMin` | 10/min | Login action **and** credentials-callback (independent of the form); Admin → Sign-in |
| `portalPageLoadsPerMin` | 30/min | Portal page loads per IP; Admin → Rate limits. Portal evidence file downloads use a separate dedicated per-IP bucket (240/min) with `429` + `Retry-After` and `private, no-store` headers |
| `portalUploadsPerMin` | 10/min | Portal file uploads per IP; Admin → Rate limits |
| `portalSubmitPerMin` | 5/min | Portal submissions per assessment/link; Admin → Rate limits |
| `portalPasswordAttemptsPerMin` | 5/min | Portal password attempts per client IP and per (client IP, assessment); the shared assessment-wide ceiling is 10× this value; Admin → Rate limits |
| `passwordResetPerMin` | 1/min | Password reset requests per email + IP and per target email across IPs (plus a fixed 10/min per-IP guard); Admin → Rate limits |
| `breakGlassPerMin` | 10/min | Break-glass login attempts per IP; Admin → Rate limits |
| `api.defaultRateLimitPerMin` | 30/min | Authenticated API key requests per key prefix and browser-session API requests per user (binary evidence/attachment media downloads are exempt from the session limiter); per-key override `rateLimitPerMin` is set at creation in Admin → API. Failed API-key authentication attempts use separate per-IP, per-IP+prefix, and per-IP cached-prefix buckets at the same default limit; prefixes with a cached valid key limit skip the general per-IP failed-attempt precheck so a shared IP cannot lock out a valid key, while the cached-prefix bucket bounds wrong-secret work across multiple cached prefixes per IP. Failed attempts are also counted and limited while `api.enabled` is false. The default rate is cached in memory for 30 seconds for prechecks. |

API rate-limit responses return `429` with a `Retry-After` header containing the remaining seconds in the current fixed window, not `401`.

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

Evidence and attachment files are served **only** through authenticated (or token-scoped portal) routes:
- Assessment evidence uses `GET /api/files/[evidenceId]` (session or API key, requires `assessments:view`); vendors use `GET /api/portal/[token]/files/[evidenceId]` (portal token plus the password gate when set)
- Attachments use `GET /api/attachments/[attachmentId]` (session or API key; requires `vendors:view` for vendor/certification/responsibility assets or `trustcenter:manage` for Trust Center documents)
- Looks up the evidence/attachment record by ID (not a user-supplied path) and reads it via storage using the server-controlled storage key
- Sets `X-Content-Type-Options: nosniff` and `Cache-Control: private, no-store` with `Vary: Cookie` on authenticated responses
- Inline display is restricted to a **MIME type allowlist**: PDF, PNG, JPEG, GIF, WebP. All other types are forced to `application/octet-stream` download
- The brand logo (`GET /api/brand/logo`) is public by design; published Trust Center documents/badges/subprocessor logos use dedicated public raster-only, rate-limited routes. Document downloads use `trust-download`; badge images, subprocessor logos, and authenticated manager previews use separate per-IP namespaces (`trust-badge-image`, `trust-subprocessor-image`, `trust-image-preview`) with dedicated ceilings (120/min for each public image namespace, 240/min for previews) so one gallery or admin preview cannot exhaust the public budget. Published badge/subprocessor images are served `private, no-store` (with versioned URLs for replacement) so unpublishing or disabling the Trust Center takes effect immediately without lingering shared-cache copies, matching documents. The subprocessor logo route also serves draft/unpublished logos to authenticated `trustcenter:manage` managers for admin preview with `private, no-store` caching and `Vary: Authorization, Cookie`; unauthenticated requests still receive 404. Public/manager `<img>` tags load lazily.
- File access is **not** individually audited (logged only at the permission-check level)

### 9.4 File Upload

Portal file uploads are restricted by:
- **Extension allowlist:** Portal evidence uploads are configurable via `FileSettings` (default: `pdf, png, jpg, jpeg, docx, xlsx`); an empty or invalid stored list falls back to the secure defaults instead of disabling validation. Vendor, certification, and Trust Center attachments use a fixed allowlist (`pdf, png, jpg, jpeg, docx, xlsx`); badge/subprocessor images additionally allow raster GIF/WebP and are capped at 2 MB
- **Size limit:** Portal evidence uploads use configurable `maxUploadMb` (default: 20 MB, hard maximum: 100 MB) and are handled by the bounded `POST /api/portal/<token>/evidence` route, which is excluded from Next proxy body buffering, checks rate limits and portal access before reading, and enforces the size limit while streaming. Vendor/certification/Trust Center document attachments are capped at 20 MB fixed; Server Actions and proxied page routes are capped at 25 MB (20 MB plus multipart overhead). Configure the reverse proxy's body limit to 25 MB by default and up to 105 MB only for `/api/portal/`, with body/read/send timeouts of at least 300 seconds; see [Reverse Proxy](docs/deployment/reverse-proxy.md).
- **Per-question count:** Portal `FILE_UPLOAD` questions accept multiple evidence files, capped at 10 files per question (enforced server-side); each file is validated independently
- **Magic-byte validation:** File signatures are validated against expected magic bytes for every allowed extension (PDF, PNG, JPEG, GIF, WebP, ZIP-based DOCX/XLSX/PPTX/ZIP; UTF-8/NUL-free text for TXT/CSV); unknown extensions are rejected rather than passed through — a file renamed from `.exe` to `.pdf` is rejected
- **MIME type validation:** Uploads are checked against a normalized server-side MIME deny-list (case/whitespace/parameters stripped) — script-renderable types (`text/html`, `image/svg+xml`, JavaScript MIME types) are rejected. Stored attachment/evidence MIME types are derived server-side from the validated extension via a canonical map, never copied from the client-declared `File.type`; the deny-list check is defense-in-depth
- **Filename normalization:** Uploaded original filenames are reduced to their basename, stripped of control/bidi characters, normalized to NFC, and capped at 255 UTF-8 bytes while preserving the validated extension; the normalized name is what gets stored, rendered, and passed to `buildContentDisposition`
- **Drag-and-drop upload:** Vendor attachments and certifications support drag-and-drop upload with inline validation feedback, backed by the same server-side pipeline (extension, size, magic-byte, MIME). The form-based file input fallback remains available

### 9.5 File Lifecycle & Cleanup

- **Record deletion:** Deleting an assessment or vendor deletes associated evidence rows AND their physical storage files (best-effort; a missing file never blocks the DB delete)
- **Multiple evidence files:** Portal uploads append to the question's evidence list without deleting existing files; removing one file deletes that row and storage object, clears the stored response only when the last file is removed, and invalidates any answer review for the response
- **Orphan sweep:** Cron endpoint sweeps for unreferenced files older than 1 hour (backstop for any missed cleanup)

### 9.6 Strengths & Considerations

**Strengths:**
- Path traversal prevention with cross-platform guard
- File access via evidence ID (not user-supplied paths)
- MIME type allowlist for inline display + MIME deny-list for uploads
- `X-Content-Type-Options: nosniff` on all file responses
- Multi-layer cleanup: record deletion, individual evidence removal/rejected-upload cleanup, cron sweep

**Considerations:**
- No virus/malware scanning of uploaded files
- No per-file access audit logging (who accessed which file and when) — formally reviewed and dismissed as risk-register item L-2

### 9.7 Cloud Storage (S3 / Azure Blob)

External cloud storage is supported through the same `FileStorage` interface. A Storage section in Admin lets admins configure AWS S3 or Azure Blob as the storage backend. The provider is selected lazily at runtime — no restart required.

**Provider selection:**
- Default: local disk (`EVIDENCE_STORAGE_PATH` env var)
- Configurable per-provider: S3 (bucket, region, access key ID, secret access key) and Azure (connection string, container name)
- Secrets are encrypted at rest using the same AES-256-GCM pattern as SMTP/SSO credentials
- Fails closed if configured cloud initialization fails (returns an error instead of silently writing to local disk)

**Strengths:**
- Same `FileStorage` interface for all providers — no application code changes needed to switch
- Dynamic SDK imports (`@aws-sdk/client-s3`, `@azure/storage-blob`) — no bundle bloat for local-only deployments
- Credential fields are write-only (blank submissions preserve existing secrets)
- Credential changes and provider switches re-resolve the cached client immediately

**Considerations:**
- No automatic file migration between providers. Switching storage backends requires manual migration of existing files
- Cloud SDKs are regular dependencies (`@aws-sdk/client-s3`, `@azure/storage-blob`) in `package.json` — installed automatically with `npm install`
- S3 `ListObjectsV2` API calls incur cost during the cron orphan sweep (acceptable for the data volumes of a small-business TPRM tool)
- Cloud credentials stored in the database — a DB compromise could expose them if `APP_ENCRYPTION_KEY` is also compromised

### 9.8 Attachment Model

A polymorphic `Attachment` model (`entityType` + `entityId`) supports file uploads on any entity. Currently used for:
- **VendorCertification** — certificates, audit reports
- **Vendor** — contracts, letters of engagement, scope documents
- **TrustCenterDocument** — published Trust Center policy/report downloads
- **CustomerResponsibilityAction** — evidence attached to customer-responsibility actions

Attachments are served through `GET /api/attachments/[attachmentId]` with the same security profile as evidence files (authenticated, `nosniff`, MIME allowlist for inline display). Files are stored through the same `FileStorage` interface and deleted on record removal.

---

## 10. Logging, Audit & Monitoring

### 10.1 Audit Log

All state-changing operations are recorded in the `AuditLog` table:

| Field | Description |
|-------|-------------|
| `userId` | The user who performed the action (nullable via SetNull — "Deleted user" on user deletion) |
| `action` | One of 60 distinct action codes (e.g., `LOGIN`, `CREATE_VENDOR`, `REVIEW_DECISION`) |
| `entityType` | The target entity type (e.g., `Assessment`, `Vendor`, `Template`) |
| `entityId` | The target entity ID |
| `meta` | JSON field for additional context (e.g., review decision, note, changed field names and safe before/after values, login IP address and user agent) |
| `createdAt` | Timestamp of the event |

### 10.2 Audited Events

The audit covers 60 distinct actions across the following domains:

- **Authentication:** LOGIN (records the client IP address, browser user agent, and identity provider; includes `breakGlass: true` when the sign-in used a consumed break-glass token); self-service password reset (`RESET_PASSWORD` with `via: "reset_link"` plus the target user as actor/entity)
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
- **Audit writes are awaited:** template mutations call `await logAudit()` rather than a fire-and-forget wrapper, so audit rows are written before the action returns and failures are surfaced instead of being silently dropped
- **Redaction:** entity edits store safe before/after values; passwords, secrets and attachments are recorded by field name only, while role permission changes record permission keys. Settings saves store changed keys only
- **Retention:** Configurable via `audit.retentionDays` setting (seeded default: 90 days; set 0 to disable pruning, and absent setting falls back to 0). The cron job prunes entries older than the configured retention period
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
- Comprehensive event catalog (60 distinct actions)
- User-preserving deletion (SetNull)
- Fire-and-forget logging doesn't block operations
- Configurable retention with cron pruning
- Failed email tracking with retry capability

**Considerations:**
- No read-audit events — viewing a vendor, assessment, or evidence file is not recorded. Formally reviewed and dismissed as risk-register item L-2
- No tamper-proofing — audit logs are regular DB rows without hash-chaining or append-only guarantees. A database-level attacker could modify or delete audit records. Formally reviewed and dismissed as risk-register item L-3
- No SIEM-friendly export format (e.g., NDJSON or CEF/Syslog)
- The last scheduler run is stored in `cron.lastRun` and shown in Admin → Scheduling, but missed runs do not trigger an alert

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
- Email templates rendered via React Email (`react-email`) - components handle HTML encoding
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
| Base image | `node:26.15.1-slim` (Debian) | Appropriate - slim variant reduces attack surface |
| Non-root user | `USER node` (non-root) | H-1 fix — directories `/app/.storage/evidence` and `/app/data/uploads` created with `node:node` ownership before user switch |
| Read-only root filesystem | Not configured | Deploying with `read_only: true` would require additional writable volume mounts |
| Resource limits | Configured (1.0 CPU / 1 GB app, 0.5 CPU / 512 MB db) | L-4 fix — env-overridable: `APP_CPU_LIMIT`, `APP_MEMORY_LIMIT`, `DB_CPU_LIMIT`, `DB_MEMORY_LIMIT` |
| Health check | `/api/health` (200 = healthy) | Adequate |
| Exposed port | 3000 bound to `127.0.0.1` only | Place a reverse proxy (Caddy/nginx) in front for TLS; do not publish port 3000 externally |

### 12.2 Deployment Constraints

- `CRON_SECRET` is **required in production** — the app refuses to boot without it (enforced at env validation). Build phase is exempted so `next build` runs without runtime secrets
- `TRUSTED_PROXY_COUNT` defaults to `0` (no proxy) — must be set to the actual hop count behind a reverse proxy
- `docker-compose.yml` has no default secrets or database credentials: `POSTGRES_PASSWORD`, `AUTH_SECRET`, `APP_ENCRYPTION_KEY`, and `CRON_SECRET` must be supplied in the deployment environment, and the app's `DATABASE_URL` is constructed from `POSTGRES_PASSWORD`
- Port 3000 is bound to loopback only (`127.0.0.1:3000:3000`) in the provided compose file — production deployments should place a reverse proxy (Caddy, nginx) in front for TLS and not publish port 3000 externally

### 12.3 Database

- Prisma migrations are applied on container start (`prisma migrate deploy`) — if a migration fails, the container enters a restart loop
- Password hashes and API key hashes stored in the database — bcrypt provides protection against offline cracking
- Encrypted secrets (SMTP password, SSO client secrets, cloud storage credentials, Generic webhook signing secrets, and portal token re-display copies) use AES-256-GCM with the key stored outside the database in the `APP_ENCRYPTION_KEY` environment variable — a DB compromise alone cannot decrypt stored secrets
- Database credentials are passed via environment variables — not stored in application code

### 12.4 Backup Guidance

Backup scripts (`scripts/backup.sh` / `scripts/backup.ps1`) are provided for `pg_dump` operations. Both require an explicit database password (`PGPASSWORD` or `PGPASSFILE`) with no hardcoded fallback, check `pg_dump` exit status, write atomically via a temporary file, remove failed partial backups, and auto-rotate keeping the last 7 backups. Evidence files should be backed up separately from the `EVIDENCE_STORAGE_PATH` volume.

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
| `next` | 16.5.3 | Framework |
| `next-auth` | ^5.0.0-beta.32 | Authentication (beta) |
| `bcryptjs` | ^3.0.3 | Password/API key hashing |
| `@prisma/client` | ^7.10.1 | Database ORM |
| `nodemailer` | ^10.6.11 | Email transport |
| `zod` | ^4.4.3 | Input validation |
| `@react-pdf/renderer` | ^4.9.2 | PDF generation |
| `react-email` | ^6.11.23 | Email template rendering |
| `recharts` | ^3.11.3 | Dashboard charts |
| `sonner` | ^2.0.7 | Toast notifications (shadcn/ui) |
| `@tanstack/react-table` | ^9.3.8 | Sortable data tables |
| `@uiw/react-md-editor` | ^4.2.8 | WYSIWYG Markdown editor |
| `react-markdown` | ^10.1.0 | Markdown rendering (portal help text) |
| `marked` | ^18.4.4 | Markdown-to-HTML conversion (email) |

### 13.2 Supply Chain Notes

- `bcryptjs` (pure JavaScript) is used over `bcrypt` (native C++ bindings) — deliberate choice to avoid native compilation issues in CI/CD and container builds. bcryptjs provides equivalent security
- `next-auth` v5 is in beta. Monitor for stable releases and security advisories. The beta API may contain undiscovered vulnerabilities
- `zod` v4 is a major version — verify that breaking changes from v3 are understood and accommodated
- Dependabot (`.github/dependabot.yml`) and a security-audit workflow cover npm, GitHub Actions, and Docker updates weekly; `npm audit` is run in CI

---

## 14. Data Lifecycle & Privacy

### 14.1 Data at Rest

| Data Type | Storage | Protection |
|-----------|---------|------------|
| Passwords | `User.passwordHash` (DB) | bcryptjs 12 rounds |
| API keys | `ApiKey.keyHash` (DB) | bcryptjs 12 rounds |
| SMTP password | DB Settings | AES-256-GCM encrypted |
| SSO client secrets | DB Settings | AES-256-GCM encrypted |
| Storage credentials | DB Settings | AES-256-GCM encrypted |
| Webhook signing secrets | DB Settings | AES-256-GCM encrypted |
| Portal tokens | `Assessment.accessToken` (encrypted) + `tokenHash` (DB) | AES-256-GCM at rest; SHA-256 for lookup |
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

### Register conventions

- One row per root cause. If the same issue was found by more than one review, keep one row and list both sources.
- IDs are permanent. Never renumber an existing finding.
- `Reported` and `Resolved` use `YYYY-MM`. `Resolved` is `-` while an item is open, deferred, or accepted.
- `Status` is one of: `Fixed`, `Accepted`, `Deferred`, `Dismissed`, `Superseded`.
- `Source` is one of: `Internal review`, `ZAP`, `External review`, `Strix source`, `Strix live`, `Customer report`.
- Severity reflects the current assessed risk. A reclassified finding keeps its ID and notes the change in the resolution.
- False positives and duplicate scanner alerts live in the appendix, not in the risk register.
- Accepted and deferred risks remain in the register with the rationale that justifies the decision.

### Critical Severity

| ID | Reported | Resolved | Source | Finding | Impact | Status | Resolution / decision |
|----|----------|----------|--------|---------|--------|--------|-----------------------|
| C-1 | 2026-07 | 2026-07 | Internal review | `copyJson` returned the same object reference instead of a clone (`lib/json.ts`) | Shared reference mutation in `sendAssessment` / `duplicateTemplate` could corrupt source template data | Fixed | Replaced with `structuredClone(value)` |
| C-2 | 2026-07 | 2026-07 | Internal review | Scoring failure left an assessment stuck at `SUBMITTED` (`lib/db/assessments.ts`) | Assessment permanently locked with no score, findings, or vendor aggregate update | Fixed | Compensating rollback restores the previous status when scoring fails |
| C-3 | 2026-07 | 2026-07 | Internal review | `bcrypt.hashSync` blocked the event loop inside a DB transaction (`lib/db/assessments.ts`) | A synchronous hash while holding an open transaction stalled all requests | Fixed | Password is hashed before the transaction and the pre-hashed value is passed in |
| C-4 | 2026-07 | 2026-07 | Internal review | A disabled user's session stayed valid until JWT expiry (`lib/auth.ts`) | Disabling an account had no effect until the token expired | Fixed | Session callback re-checks `disabled`, `sessionVersion`, and role on every request |
| C-5 | 2026-12 | 2026-12 | Strix source | Docker Compose shipped `mitch`/`mitch` database credentials and published PostgreSQL on the host | Default database access on a misconfigured deployment | Fixed | Compose now requires `POSTGRES_PASSWORD`, `AUTH_SECRET`, and `APP_ENCRYPTION_KEY`; PostgreSQL binds to `127.0.0.1` only |

### High Severity

| ID | Reported | Resolved | Source | Finding | Impact | Status | Resolution / decision |
|----|----------|----------|--------|---------|--------|--------|-----------------------|
| H-1 | 2026-07 | 2026-07 | Internal review | Container ran as root (`Dockerfile`) | Container compromise implied host root access | Fixed | Added `USER node`; storage directories are owned by `node:node` |
| H-2 | 2026-07 | 2026-12 | Internal review | Hardcoded database credentials in `docker-compose.yml` | Credential exposure in version control | Fixed | Removed defaults; Compose requires secrets and binds the database to localhost |
| H-3 | 2026-07 | 2026-12 | Internal review + Strix source | API keys could carry the full permission catalog | A key with `api:manage` could mint permissions its creator never held | Fixed | Key creation is limited to a subset of the creator's permissions; full access expands to that set; empty stored scope grants nothing |
| H-4 | 2026-07 | 2026-07 | Internal review | N+1 `findFirst` in the scoring loop (`lib/db/scoring.ts`) | Large assessments caused many sequential database roundtrips | Fixed | Batched lookup with a Map |
| H-5 | 2026-07 | 2026-07 | Internal review | TOCTOU race in `finalizeAssessment` (`lib/db/collaboration.ts`) | A concurrent review decision could allow premature finalisation | Fixed | Atomic `updateMany` guard on `status: "UNDER_REVIEW"` |
| H-6 | 2026-07 | 2026-07 | Internal review | No transaction between framework and control creation (`lib/actions/frameworks.ts`) | A failed control insert left a framework with zero controls | Fixed | Wrapped in `prisma.$transaction` |
| H-7 | 2026-07 | 2026-07 | Internal review | Audit log written after delete (`lib/actions/vendors.ts`, `lib/actions/users.ts`) | A logging failure lost attribution for a deletion | Fixed | Audit row is written before the delete |
| H-8 | 2026-07 | 2026-07 | Internal review | IDOR in `reviewAction`: `responseId` was not bound to `assessmentId` | A review decision could be applied to another assessment's response | Fixed | Response ownership is verified before the decision |
| H-9 | 2026-07 | 2026-07 | Internal review | IDOR in certification and attachment actions | Any `vendors:edit` holder could mutate another vendor's records | Fixed | Ownership and entity-type checks added to each action |
| H-10 | 2026-07 | 2026-07 | Internal review | `addUserAction` used manual truthiness checks | Invalid emails and one-character passwords could be persisted | Fixed | Replaced with `userCreateSchema` (zod) |
| H-11 | 2026-07 | 2026-07 | Internal review | Rescoring deleted `RISK_ACCEPTED` findings (`lib/db/scoring.ts`) | Accepted findings and history disappeared on resubmission | Fixed | Reconciliation deletes only `OPEN` findings |
| H-12 | 2026-07 | 2026-07 | Internal review | Per-prefix API rate-limit bypass (`lib/api-auth.ts`) | Cycling prefixes allowed unlimited attempts | Fixed | Added a per-IP limiter before prefix handling |
| H-13 | 2026-07 | 2026-12 | Internal review + Strix source | Rate-limit FIFO eviction and later fail-closed namespace caps | Flooding could evict legitimate keys or lock out every client | Fixed | Per-namespace and global caps evict the oldest key instead of failing closed |
| H-14 | 2026-07 | 2026-07 | Internal review | Database record deleted before storage files | A crash could leave permanently orphaned files | Fixed | Storage cleanup runs before the database delete |
| H-15 | 2026-07 | 2026-07 | Internal review | SSO auto-provisioning race | Concurrent first sign-ins could hit an unhandled unique violation | Fixed | Atomic upsert for new SSO users |
| H-16 | 2026-07 | 2026-12 | Internal review + Strix source | First-run setup TOCTOU (`app/(auth)/setup/actions.ts`) | Concurrent submissions could create a second administrator | Fixed | `createFirstAdmin()` claims the first admin inside a serializable transaction |
| H-17 | 2026-07 | 2026-07 | Internal review | Stale role assignment in active sessions (`lib/auth.ts`) | A role change had no effect until re-login | Fixed | Session callback re-queries the role on every request |
| H-18 | 2026-07 | 2026-12 | Internal review + Strix live | No server-side idle timeout; the earlier `token.exp` approach was overwritten by Auth.js | A copied token remained usable after the configured idle window | Fixed | `users.lastActiveAt` is checked on every request; activity refreshes it at most once per minute |
| H-19 | 2026-07 | 2026-07 | Internal review | `bcrypt.compareSync` on every API request (`lib/api-auth.ts`) | Event-loop stalls under API load | Fixed | Async `bcrypt.compare` / `bcrypt.hash` |
| H-20 | 2026-08 | 2026-08 | External review | Portal password gate accepted a cookie echoing the public token | Anyone with the questionnaire link could bypass the password | Fixed | Cookie is an HMAC of the token and password hash; compared in constant time |
| H-21 | 2026-08 | 2026-08 | External review | Exported `generateResponsibilityActions` Server Action had no permission check | Any authenticated user could write responsibility actions | Fixed | Orchestration moved to the DB layer; the unguarded action was removed |
| H-22 | 2026-08 | 2026-08 | External review | Brand-logo upload trusted the client MIME type and allowed inline SVG | Stored XSS in the application origin | Fixed | Extension allowlist, magic-byte validation, strict MIME map, `nosniff` |
| H-23 | 2026-08 | 2026-08 | External review | Cron orphan sweep omitted attachment storage keys | Live attachments could be deleted while their DB rows persisted | Fixed | Attachment keys are included and the sweep is unit-tested |
| H-24 | 2026-12 | 2026-12 | Strix source + live | Portal password gate was enforced only on page render, not on every Server Action or the submitted view | Token holders could write, upload, comment, or submit without the password | Fixed | Every portal action shares the password gate; submitted views are gated |
| H-25 | 2026-12 | 2026-12 | Strix source + live | Delegated administrators could grant roles or SSO auto-provision roles beyond their own permissions | Privilege escalation to Admin through user, role, or SSO settings | Fixed | Subset checks on role grants, user creation, role edits, and SSO auto-provision |
| H-26 | 2026-12 | 2026-12 | Strix source + live | SSO-only mode was UI-only and SSO linking trusted unverified email claims | Local password bypass and account takeover through a permissive IdP | Fixed | Credentials callback rejects password login in SSO-only mode; Google/OIDC require `email_verified`; Entra requires a domain and never auto-links existing local accounts |
| H-27 | 2026-12 | 2026-12 | Strix source + live | The vendor bearer link was rendered to every `assessments:view` holder, including Viewer | A read-only user could act as the vendor without authentication | Fixed | Portal link is rendered only to `assessments:edit` |
| H-28 | 2026-12 | 2026-12 | Strix source | API-key creation accepted permissions outside the creator's set | A low-privileged `api:manage` holder could mint privileged keys | Fixed | `resolveApiKeyPermissions()` contains the requested set; full access means the creator's set |
| H-29 | 2026-12 | 2026-12 | Internal review | Risk-register vendor filter exposed vendor options and filtering to roles without `vendors:view` | Assessment-view-only users could enumerate vendor names and filter findings by vendor | Fixed | Vendor options/filter hidden without `vendors:view`; page and server action strip `vendorId` and responsibility mode; RBAC e2e covers a crafted URL |
| H-30 | 2026-12 | 2026-12 | Internal review | Assessment list/creation/export/bulk-send surfaces exposed vendor catalogues and vendor tiers to roles with assessment permissions but no `vendors:view` | Assessment-only users could enumerate vendors, filter by vendor ID, or read tier data | Fixed | Vendor-scoped creation/bulk-send pages and actions require `vendors:view`; list, export and list actions strip `vendorId` and mask `vendorTier`; vendor links hidden without permission; RBAC e2e covers crafted URLs and restricted roles |
| H-31 | 2026-12 | 2026-12 | Internal review | A delegated `settings:manage` holder could point Custom OIDC at an issuer they control and link its verified email to an existing privileged local account | Account takeover through admin-configurable OIDC email linking | Fixed | Custom OIDC no longer auto-links to existing local accounts by email; only existing linked identities or domain-provisioned new users can sign in (Google remains the only email-linking provider) |
| H-32 | 2026-12 | 2026-12 | Internal review | Rescoring or resubmitting a still non-compliant response re-raised a new OPEN auto-finding after the reviewer had resolved the old one | Reviewer remediation/risk-acceptance decisions were undone | Fixed | Reconciliation checks the response's previous compliance state and existing resolved findings; a new OPEN finding is created only when the response was previously compliant, hidden, or not applicable |
| H-33 | 2026-12 | 2026-12 | Internal review | The scheduler's in-process lock was duplicated across production bundles, allowing the internal tick and `/api/cron/run` to run jobs concurrently | Duplicate notifications/board packs and overlapping scheduled work | Fixed | A database-backed scheduler lease (`scheduler_leases`) is acquired atomically, renewed during runs, released in `finally`, and expires after a crash; under normal operation only one run executes across processes, bundles, and instances, and a run aborts remaining side-effecting jobs when renewal is lost or the lease expires. Lease timing uses the application clock (clock skew or a stall longer than the TTL can allow brief overlap; keep hosts synchronized), with per-window dedupe and atomic claims reducing duplicate sends |

### Medium Severity

| ID | Reported | Resolved | Source | Finding | Impact | Status | Resolution / decision |
|----|----------|----------|--------|---------|--------|--------|-----------------------|
| M-1 | 2026-07 | - | Internal review | No MFA support | Account compromise through credential theft | Dismissed | SSO deployments inherit IdP MFA/conditional access; local accounts are for small deployments |
| M-2 | 2026-07 | 2026-07 | Internal review | Upload validation used only MIME type and extension | A renamed executable could pass validation | Fixed | Server-side magic-byte validation on all upload paths |
| M-3 | 2026-07 | - | Internal review | `next-auth` is in beta | Undiscovered auth-framework vulnerabilities | Deferred | Monitor Auth.js releases and security advisories |
| M-4 | 2026-07 | - | Internal review | In-memory rate limiting is not shared across processes | Rate limits are bypassed if the app scales horizontally | Accepted | Correct for the single-container deployment; use Redis if scaling out |
| M-5 | 2026-07 | 2026-07 | Internal review | Password minimum length was not enforced in `addUserAction` | One-character passwords could be created | Fixed | Resolved with H-10 |
| M-6 | 2026-07 | 2026-07 | Internal review | Break-glass token had no expiry | A leaked token permanently re-enabled local auth | Fixed | 24-hour expiry, single-use, hashed storage |
| M-7 | 2026-07 | 2026-07 | Internal review | `timingSafeEqualString` leaked the expected length | Timing oracle on `CRON_SECRET` | Fixed | SHA-256 both inputs before constant-time comparison |
| M-8 | 2026-07 | 2026-07 | Internal review | `Content-Disposition` header injection | CRLF injection into response headers | Fixed | Filenames are URL-encoded |
| M-9 | 2026-07 | 2026-12 | Internal review + Strix live | Page parameters could become `NaN` or negative | Prisma `skip` errors and 500 responses | Fixed | Central pagination normalisation clamps page and page size |
| M-10 | 2026-07 | 2026-07 | Internal review | Unbounded `pageSize` on the audit endpoint | Large result sets could exhaust memory | Fixed | Capped audit page size |
| M-11 | 2026-07 | 2026-07 | Internal review | `AUTH_SECRET` minimum length was 1 character | Weak JWT signing key | Fixed | Minimum 32 characters |
| M-12 | 2026-07 | 2026-07 | Internal review | Delete-user flow had no impact preview | Orphaned relations were deleted without warning | Fixed | Two-phase deletion with an impact summary |
| M-13 | 2026-07 | 2026-07 | Internal review | No maximum portal answer length | Large answer payloads could bloat storage and pages | Fixed | 50,000-character limit |
| M-14 | 2026-07 | 2026-07 | Internal review | Notification counts ignored `userId` | API returned org-wide counts when a user was named | Fixed | Counts are explicitly org-wide |
| M-15 | 2026-07 | 2026-07 | Internal review | `computeTotalScore` returned `0` for all-N/A assessments | Callers could not distinguish "nothing to score" from 0% | Fixed | Returns `null` when the denominator is zero |
| M-16 | 2026-07 | 2026-07 | Internal review | Portal password used bcrypt at 10 rounds | Slightly weaker brute-force resistance | Fixed | Raised to 12 rounds; existing hashes still verify |
| M-17 | 2026-07 | 2026-07 | Internal review | Plaintext `accessToken` stored beside `tokenHash` | DB compromise exposed usable portal tokens | Fixed | Lookups use `tokenHash`; `accessToken` is now AES-256-GCM encrypted at rest (legacy values encrypted on boot) |
| M-18 | 2026-07 | 2026-07 | Internal review | `createRoleAction` re-threw non-P2002 Prisma errors | Internal schema details leaked to clients | Fixed | Generic error message |
| M-19 | 2026-07 | 2026-07 | Internal review | Documentation described a sliding-window limiter that was actually fixed-window | Documentation mismatch | Fixed | Documentation updated to fixed-window |
| M-20 | 2026-07 | 2026-07 | Internal review | `submitAssessment` still looked up the plaintext token | DB compromise exposed usable tokens | Fixed | Lookup uses `tokenHash` |
| M-21 | 2026-08 | 2026-08 | External review | `CRON_SECRET` had no minimum length in production | Short secrets were brute-forceable | Fixed | Production requires at least 32 characters; failed attempts are throttled |
| M-22 | 2026-08 | 2026-08 | External review | API responses lacked baseline security headers | MIME confusion and framing risk on file routes | Fixed | API responses receive the baseline header set |
| M-23 | 2026-08 | 2026-08 | External review | PDF/report routes had no rate limit | Authenticated users could pin server CPU | Fixed | 10 requests/minute per user |
| M-24 | 2026-08 | 2026-08 | External review | Vendor comments had no length cap or rate limit | Comment flooding and oversized rows | Fixed | 2,000-character cap and configurable per-minute limit |
| M-25 | 2026-08 | 2026-08 | External review | `/api/docs` served the OpenAPI spec unauthenticated | Endpoint inventory leaked to anonymous probes | Fixed | Requires authentication and `api:manage` |
| M-26 | 2026-12 | 2026-12 | Strix source + live | CSV exports did not neutralise formula prefixes or all CSV sinks used ad-hoc quoting | Spreadsheet formula injection from vendor-controlled values | Fixed | Every CSV sink uses the formula-safe `csvEscape` |
| M-27 | 2026-12 | 2026-12 | Strix source + live | Client IP trusted an unconfigured `X-Real-IP` value | Rate-limit and API-key allowlist bypass | Fixed | Only configured proxy hops or a dedicated header are trusted |
| M-28 | 2026-12 | - | Strix source | No trusted proxy configured means every client shares one `unknown` rate-limit bucket | Anonymous denial of login, portal, API, and trust-center traffic | Accepted | Production logs a warning; deploy behind a proxy and set `TRUSTED_PROXY_COUNT` or `CLIENT_IP_HEADER` |
| M-29 | 2026-12 | 2026-12 | Strix source + live | SSRF allow-list missed mapped IPv6, private ranges, and redirects | Server-side requests could reach internal networks | Fixed | Canonicalisation, DNS resolution, private-range checks, redirect refusal, and pinned-IP connections with Host/SNI validation |
| M-30 | 2026-12 | 2026-12 | Strix source | Attachment endpoints resolved files without checking the owning entity type | Viewers could read trust-center drafts through the vendor attachment route | Fixed | Entity-type and permission checks in the attachment route |
| M-31 | 2026-12 | 2026-12 | Strix source | Template child objects were mutated by ID without ownership binding | A user could edit another template's sections or questions | Fixed | Child IDs are checked against the named template |
| M-32 | 2026-12 | 2026-12 | Strix source | `webhooks:manage` alone could exfiltrate vendor and assessment data | A low-privileged role could receive sensitive payloads | Fixed | Webhook management also requires vendor and assessment read permissions |
| M-33 | 2026-12 | 2026-12 | Strix live | Forgot-password response time revealed whether an account existed | Account enumeration and targeted phishing | Fixed | Token issuance and SMTP delivery deferred with `after()`; identical responses; per-email and per-IP throttling |
| M-34 | 2026-12 | 2026-12 | Strix source | API-key prefix rate limiting was charged before key verification | An attacker knowing a prefix could exhaust the key's budget | Fixed | Per-prefix limits are cached after first successful verification and checked before database/bcrypt work; failed attempts use per-IP and per-IP+prefix buckets, with cached prefixes skipping the per-IP precheck |
| M-35 | 2026-12 | 2026-12 | Strix source | Namespace caps could be filled before validation, locking out all clients | Unauthenticated denial of portal, login, and API | Fixed | Oldest-key eviction replaces fail-closed namespace caps; portal limits run after token resolution |
| M-36 | 2026-12 | 2026-12 | Strix source | Repository-known `AUTH_SECRET` placeholder passed production validation | Session-cookie forgery if the example was deployed unchanged | Fixed | Compose requires a real secret; `.env.example` ships empty required values |
| M-37 | 2026-12 | 2026-12 | Strix live | `sendBackToVendorAction` lacked a state precondition | Clarification mail could be sent for a never-sent assessment | Fixed | Requires `SUBMITTED` or `UNDER_REVIEW` before reopening |
| M-38 | 2026-12 | - | Strix source | Vendor `Not Applicable` answers remove questions from review and scoring | A vendor can bypass an unresolved clarification and inflate compliance | Accepted | Documented product decision; revisit if N/A must not close required questions |
| M-39 | 2026-12 | - | Strix source | `settings:manage` can configure SSO/SMTP and take over accounts | The permission is effectively administrative | Accepted | Treat `settings:manage` as an admin-tier grant; a finer permission split is a future design change |
| M-40 | 2026-12 | 2026-12 | Internal review | Next buffered proxy request bodies up to 105 MB globally to support large uploads | Unauthenticated clients could force large memory allocations before route-level rate limits | Fixed | Portal evidence now uses the bounded `POST /api/portal/<token>/evidence` API route (excluded from proxy buffering, preflight rate-limit/access checks, bounded body read); Server Action/proxy caps lowered to 25 MB; reverse-proxy body limits and 300s timeouts documented in `docs/deployment/reverse-proxy.md` |
| M-41 | 2026-12 | 2026-12 | Internal review | Admin log and risk-register list filters/actions accepted unvalidated dates, status/severity/sort, responsibility status, inherited object keys (e.g. `toString`), and unbounded page/page-size values | Malformed input could trigger Prisma validation errors (500) or bypass page-size allowlists | Fixed | Zod filter schemas and DB-loader guards validate dates, text and enums, reject inherited keys, restrict admin page sizes to the allowlist, and bound and clamp pages |
| M-42 | 2026-12 | 2026-12 | Internal review | Assessment/vendor list and export server actions and assessment API routes accepted unvalidated filter inputs; email-log recipient truncation differed between client and server | Malformed status/date/page fields could reach Prisma or leave client state and URL out of sync with server filtering | Fixed | Shared Zod parsers validate and sanitise internal list/export and API filters (status/date/page/pageSize/query/vendorId/overdue); clients store and sync sanitised values; OpenAPI documents the vendor-assessment status enum |

### Low Severity

| ID | Reported | Resolved | Source | Finding | Impact | Status | Resolution / decision |
|----|----------|----------|--------|---------|--------|--------|-----------------------|
| L-1 | 2026-07 | 2026-07 | Internal review | Portal password used bcrypt at 10 rounds | Slightly weaker brute-force resistance | Fixed | Resolved by M-16 |
| L-2 | 2026-07 | - | Internal review | No read-audit events | Cannot determine who viewed sensitive data | Dismissed | Mutation audit is the required record for the target environments |
| L-3 | 2026-07 | - | Internal review | No audit log tamper-proofing | A DB-level attacker can modify audit rows | Dismissed | DB write access already implies full compromise |
| L-4 | 2026-07 | 2026-07 | Internal review | No container resource limits | Resource-exhaustion denial of service | Fixed | CPU/memory limits in Compose |
| L-5 | 2026-07 | - | Internal review | Key derivation uses single-pass SHA-256 | Non-ideal for PBKDF | Deferred | Input is a high-entropy random key |
| L-6 | 2026-07 | 2026-07 | Internal review | No IPv6 CIDR support in API-key allowlists | IPv6 restrictions not enforced | Fixed | BigInt CIDR implementation with tests |
| L-7 | 2026-07 | 2026-07 | Internal review | No CSP violation reporting | CSP misconfigurations were invisible | Fixed | `report-uri /api/csp-report` |
| L-8 | 2026-07 | 2026-07 | Internal review | `hasLocalPassword` threw on null | Unexpected exception | Fixed | Null-safe check |
| L-9 | 2026-07 | 2026-07 | Internal review | `resolveEntityNames` swallowed errors | Debugging was harder | Fixed | Logs the error before continuing |
| L-10 | 2026-07 | 2026-07 | Internal review | `Record<string, unknown>` bypassed Prisma typing | Typos in filters were silently ignored | Fixed | Typed as `Prisma.NotificationLogWhereInput` |
| L-11 | 2026-07 | 2026-07 | Internal review | Azure connection-string suffix appeared in fingerprints | Partial credential material in logs | Fixed | Full connection string is SHA-256 hashed |
| L-12 | 2026-07 | 2026-07 | Internal review | Wrong `entityId` in `removeAttachmentAction` revalidation | No-op cache invalidation | Fixed | Resolved with H-9 |
| L-13 | 2026-07 | 2026-07 | Internal review | Missing `Cache-Control: no-store` on auth pages | Auth pages could be cached | Fixed | Auth layout is dynamic |
| L-14 | 2026-07 | 2026-12 | Internal review | `X-Powered-By` header leaks the framework | Reconnaissance aid | Fixed | Disabled in `next.config.ts` with `poweredByHeader: false` |
| L-15 | 2026-07 | - | Internal review | `Server` header leaks version information | Reconnaissance aid | Deferred | Suppress at the reverse proxy |
| L-16 | 2026-07 | 2026-07 | Internal review | No secret-rotation guidance for `APP_ENCRYPTION_KEY` | A key change can permanently destroy encrypted settings | Fixed | Rotation and recovery guidance in deployment docs |
| L-17 | 2026-07 | 2026-07 | Internal review | No cron execution timestamp | Missed runs were invisible | Fixed | `cron.lastRun` setting and Admin display |
| L-18 | 2026-07 | 2026-07 | Internal review | API keys had no usage metrics beyond `lastUsedAt` | Abuse was hard to detect | Fixed | `requestCount` and Admin display |
| L-19 | 2026-08 | 2026-08 | External review | Health endpoint disclosed version, commit, build time, and uptime anonymously | Fingerprinting aid | Fixed | Returns only `{ status: "ok" }` |
| L-20 | 2026-12 | 2026-12 | Strix source | Reset tokens survived a password change or new token issuance | A captured reset link stayed usable for its full hour | Fixed | Password changes and new issuance retire outstanding tokens |
| L-21 | 2026-12 | 2026-12 | Strix source | Trust-center badge and subprocessor image routes ignored the global disable switch | Images stayed public after the trust center was disabled | Fixed | Both image routes check `enabled` |
| L-22 | 2026-12 | 2026-12 | Strix source | Portal comments were not bound to the token's assessment | A token holder could comment on a different assessment | Fixed | The question must belong to the token's assessment |
| L-23 | 2026-12 | 2026-12 | Strix source | Authenticated evidence/attachment responses had no `Cache-Control` | Shared caches could retain vendor files | Fixed | `private, no-store` and `Vary: Cookie` |
| L-24 | 2026-12 | 2026-12 | Strix source | Internal reviewer notes were republished as vendor-visible comments | Internal reasoning could leak to the vendor | Fixed | Only clarification-requested notes are republished |
| L-25 | 2026-12 | 2026-12 | Strix source | Reviewer approvals survived a later vendor edit | Finalisation could accept an approval that predated the answer | Fixed | Saving answers invalidates prior approvals for those responses |
| L-26 | 2026-12 | - | Strix source | Metadata titles were resolved before the page permission check | Gated record titles leaked to under-privileged sessions | Deferred | Low-value metadata; fix when touching the detail routes |
| L-27 | 2026-12 | 2026-12 | Strix source | Last-administrator protection could be raced | Two concurrent removals could leave no administrator | Fixed | Administrative mutations guard the last active admin transactionally and concurrent-removal behavior is tested |
| L-28 | 2026-12 | - | Strix live | A copied JWT remains valid after normal sign-out | A stolen token stays usable until idle expiry or revocation | Accepted | Stateless JWT limitation; use password change, disable, or delete to revoke |
| L-29 | 2026-12 | 2026-12 | Strix source | DNS rebinding between SSRF validation and connection | A controlled DNS name could resolve to an internal address after validation | Fixed | Outbound fetches resolve once and connect to the validated IP with Host/SNI pinning; redirects refused and response bodies capped |
| L-30 | 2026-12 | 2026-12 | Strix source | Assessment creation accepted unpublished templates | A draft questionnaire could be instantiated and read through the portal | Fixed | Assessment creation, bulk send, and self-assessment creation require PUBLISHED templates; sending an assessment also re-checks template status |
| L-31 | 2026-12 | 2026-12 | Internal review | Risk-register finding cards show vendor names to callers without `vendors:view` | Vendor identity is part of assessment-derived finding context | Accepted | Finding vendor name and API `vendorId` filtering are treated as assessment-derived context available with `assessments:view`; UI vendor links, filter dropdowns, vendor catalogues and responsibility mode still require `vendors:view`, and without it vendor names render as plain text |
| L-32 | 2026-12 | 2026-12 | Internal review | Vendor profile/framework views show assessment-derived compliance summaries and heatmap to callers with `vendors:view` only | A custom vendor-reader role can see vendor-level compliance metrics but not individual assessment detail/findings | Fixed | Assessment-derived vendor detail scores, compliance widgets, framework coverage, and vendor framework pages now require `assessments:view` in addition to `vendors:view`; vendor-only readers see profile, certifications, responsibilities, and their own compliance card |

### Assessment history

| Period | Review | Scope and result |
|--------|--------|------------------|
| 2026-07 | Internal deep code audit | Initial Critical/High/Medium/Low register; most items fixed in the same period |
| 2026-08 | External full-solution review | Ten findings (AR-1 to AR-10) covering portal auth, Server Actions, upload validation, file lifecycle, headers, rate limits, API docs, and health disclosure |
| 2026-12 | Strix source and authenticated live reruns | Source and live scans across four hardening batches; all Critical/High findings remediated, remaining items accepted or deferred above |
| 2026-12 | Combined three-reviewer peer review of `ui-refresh` | UI/API consistency, accessibility, RTL, CSV metadata, pagination and validation findings fixed; security-relevant items recorded as H-29 and M-41 |
| 2026-12 | ZAP 2.17.0 | No exploitable application-layer findings; all alerts were framework false positives |

### Penetration Test False Positives (ZAP 2.17.0 - 8 July 2026)

The following ZAP alerts are false positives introduced by Next.js App Router architecture. ZAP's attack engine targets traditional server-rendered form submissions and does not understand React Server Components (RSC) wire format or Next.js Server Action CSRF protection.

| ID | ZAP Alert | Risk | Targeted Endpoint | Why False Positive |
|----|-----------|------|-------------------|--------------------|
| PT-FP1 | SQL Injection (8 instances) | High | `/forgot-password`, `/login` | ZAP mutated the `$ACTION_1:1` parameter - this is Next.js's RSC action payload boundary marker, not a user-controlled value. Mutating it causes Next.js to reject the Server Action as corrupt, which ZAP's boolean-blind detector interprets as SQLi. All actual queries use Prisma with parameterized statements - no string concatenation |
| PT-FP2 | Path Traversal (1 instance) | High | `/api/auth/signin/oidc?callbackUrl=` | Auth.js validates `callbackUrl` as a URL for HTTP redirect only; it never performs filesystem access. The probed path has no path traversal semantics |
| PT-FP3 | Absence of Anti-CSRF Tokens (5 instances) | Medium | `/login`, `/forgot-password` | ZAP looks for traditional CSRF tokens. Next.js Server Actions use the `$ACTION_KEY` field, a cryptographic value bound to the action and session, which ZAP does not recognise |
| PT-FP4 | CSP Header Not Set (Systemic) | Medium | `mitchtask.mnafranklin.com/*` | CSP is applied only to document GET requests via nonce-based `strict-dynamic`. API, RSC, and static responses intentionally receive no CSP |
| PT-FP5 | CSP: style-src unsafe-inline (Systemic) | Medium | `mitchtask.mnafranklin.com/*` | Intentional: Tailwind CSS v4 injects styles at build/runtime. Scripts still use nonce plus `strict-dynamic` |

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
**App version:** 1.9.2
