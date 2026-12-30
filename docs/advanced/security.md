# Security

## Authentication methods

Mitch‑Risk supports two authentication paths for internal staff:

### Email / password

- Passwords hashed with **bcryptjs** (12 rounds)
- 12 character minimum and 72 UTF-8 byte maximum enforced for new/reset/changed passwords (bcrypt input limit). Login and current-password verification accept longer input so pre-existing legacy >72-byte passwords still work and can be changed to a compliant password; admin reset is also available
- Password reset: 256-bit random secret, bcrypt-hashed at rest, 1-hour expiry, single-use, rate-limited; reset links carry the token in the URL fragment (`/reset-password#token=...`), which is never sent to servers or access logs and is stripped from the address bar after the page loads

### SSO (Single Sign-On)

- **Microsoft Entra ID**, **Google Workspace**, **Custom OIDC** (Auth0, Keycloak, etc.)
- Auto-provisioned users get no local password (prevents bypass)
- Google/OIDC require `email_verified: true`; Entra requires **Restrict to domain**; only Google may link to an existing local account by verified email (Entra and Custom OIDC never auto-link)
- See [SSO Configuration](../configuration/sso) for setup

## Break-glass access

When SSO-only mode is enabled (local login hidden), a **break-glass URL** provides emergency access:

1. Generate under **Admin → Sign-in → Break-glass**
2. URL format: `/login#breakGlass=<token>` — the token stays in the URL fragment (not sent to servers or access logs), is read client-side, removed from the address bar, and submitted in the Server Action POST body
3. Token is bcrypt-hashed and stored as a JSON object with a consumed flag (not stored plaintext)
4. Tokens expire 24 hours after generation and are consumed by the first successful local sign-in
5. Opens the local login form; rate-limited to 10/min per IP
6. Regenerate to issue a new URL (URLs generated before this change using `?breakGlass=` must be regenerated)

## Session security

| Property | Value |
|---|---|
| Session type | Stateless JWT (Auth.js v5) |
| Cookie flags | `httpOnly`, `secure` (production), `sameSite: lax` |
| Signing secret | `AUTH_SECRET` env var (validated at boot) |
| Client-side idle timeout | Configurable (default 30 min). A 60s countdown warns before forced sign-out. The server enforces the same idle window through `users.lastActiveAt`, checked on every request; activity refreshes it at most once per minute. A copied JWT remains valid after normal sign-out until it is idle-expired, revoked by `sessionVersion` (including by any later login), or naturally expires |

## API security

- **API keys** format: `mrk_<8-hex-prefix>.<48-hex-secret>`
- Keys are bcrypt-hashed in the database; prefix enables indexed lookup without full table scan
- IP allowlisting via CIDR (empty = all IPs allowed)
- Configurable expiry (30/90/180/365 days or permanent)
- Per-key permission scoping - a key can only be granted permissions the creator already holds at creation time; “full access” stores a snapshot of that permission set, effective permissions are intersected with the creator's current role on every request, and disabling or deleting a user disables their keys
- API key auth must be enabled globally under **Admin → API**

## Portal token security

- Vendor questionnaire links use 43-character base64url tokens (256-bit random)
- Tokens stored as a SHA-256 `tokenHash` for lookup plus an AES-256-GCM-encrypted `accessToken` copy for staff re-display/regeneration; the raw token is emailed to the vendor
- Expiry configurable (default 30 days), server-enforced
- Legacy portal tokens with a null expiry are treated as expired (fail-closed); upgrades backfill them to 30 days after the assessment's sent/created timestamp, and staff can extend or regenerate the link
- Optional bcrypt-hashed portal password for additional protection

## Update checks

Admin -> Health can check the public GitHub release feed for a newer stable release.

- Fixed host: `https://api.github.com/repos/mitchelljfranklin/mitch-risk/releases/latest`
- No instance identifier or telemetry is sent
- Cached for 24 hours in `updates.*`; automatic checks can be disabled
- 5-second timeout, redirects refused, stable releases only
- The result links to release notes; it never downloads or installs an update

## Encryption at rest

- **SMTP password**, **SSO client secrets**, **cloud storage credentials**, and **webhook signing secrets** encrypted with AES-256-GCM
- Key derived from `APP_ENCRYPTION_KEY` env var (minimum 32 characters)
- If the encryption key is rotated, old values become undecryptable — the affected feature stops working with a warning logged, but the app doesn't crash

## Content Security Policy

The app uses a nonce-based `strict-dynamic` CSP:

```
script-src 'self' 'nonce-<uuid>' 'strict-dynamic' https://cdn.jsdelivr.net 'unsafe-eval'
style-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net
img-src 'self' data: blob: https://cdn.jsdelivr.net
font-src 'self' data: https://cdn.jsdelivr.net
connect-src 'self'
object-src 'none'
base-uri 'self'
form-action 'self'
frame-ancestors 'none'
```

The nonce-based CSP is applied only to full HTML document GET requests; API, RSC, and Server Action requests receive the baseline headers without rewriting their request headers. `cdn.jsdelivr.net` supports the Swagger UI page, and `'unsafe-eval'` is required by Next.js RSC and charting libraries.

Additional headers: `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`.

CSP violation reports are sent to `/api/csp-report` in production. The public endpoint is rate-limited per client IP (30/min), rejects bodies over 16 KB without logging, and sanitizes/truncates logged violation fields before writing to the server console.

## File upload security

- Dangerous MIME types rejected via deny-list (HTML, JS, SVG, PHP, executables, shell scripts)
- Configurable max upload size (default 20 MB, maximum 100 MB)
- Configurable allowed extensions (default: pdf, png, jpg, jpeg, docx, xlsx)
- Portal `FILE_UPLOAD` questions accept multiple files, capped at 10 per question server-side
- Magic-byte (file signature) validation detects renamed files
- Content-Disposition headers URI-encoded to prevent header injection
- Evidence and attachment files are served through authenticated routes, never via raw public URLs; the brand logo is public by design, and only published Trust Center assets use dedicated public routes
