# SSO Configuration

> See also: [SSOConfig.md](https://github.com/mitchelljfranklin/mitch-risk/blob/master/SSOConfig.md) in the repo root for provider-specific setup guides (Auth0, Keycloak, Authentik, Authelia, VoidAuth, Okta).

Mitch-Risk supports Single Sign-On for internal staff via **Microsoft Entra ID**, **Google Workspace**, and **Custom OIDC** (any generic OpenID Connect provider). All configuration is done in-app under **Admin → Sign-in** (requires the **Settings: manage** permission).

All three providers can be enabled at once; each appears as its own button on the login screen. Provider credential fields appear when that provider is enabled, and existing saved credentials are preserved if it is disabled again.

## How SSO works

- **Standard OIDC / OAuth 2.0.** Mitch‑Risk is the relying party; your IdP is the authorization server. Uses the Authorization Code flow.
- **Just-in-time provisioning.** First SSO login creates a local user linked to the IdP email, assigned the configured default role. Provisioning requires both a **Default role for new SSO users** and a **Restrict to domain** value; there is no implicit fallback role.
- **Verified email is the identity key.** Google and Custom OIDC must return `email_verified: true` and an `email` claim. Entra ID does not emit `email_verified`, so it is accepted only when **Restrict to domain** is configured. Entra ID and Custom OIDC never auto-link to an existing local account by email (Custom OIDC's issuer is admin-configurable, so a verified email from it cannot prove control of an existing account); only an existing linked SSO identity or a new user provisioned within the allowed domain can sign in.
- **Domain restriction.** Optional for accounts that are already linked. Required before an unknown identity can be provisioned (e.g. `example.com`).
- **No local password.** SSO-provisioned users have no password. Their profile page hides the password section and shows read-only email. Password reset flow skips SSO-only accounts.
- **Secrets encrypted at rest.** Client secrets stored with AES-256-GCM via `APP_ENCRYPTION_KEY`, never shown again after saving.
- **SSO-only mode + break-glass.** You can disable email/password sign-in (saving requires at least one enabled SSO provider with a usable client secret). Providers without a stored, decryptable secret, or with an invalid Custom OIDC issuer, are not registered and their buttons are not shown. SSO-only mode is fail-closed: if no usable provider remains, local sign-in stays disabled and a break-glass URL is required. The credentials callback enforces the setting, not just the login screen. Generate a break-glass URL first - it re-reveals the local login form for one emergency sign-in.

## Prerequisites

1. **Set a public HTTPS URL.** `APP_URL` must be your real origin (e.g. `https://risk.example.com`). In production this determines the Auth.js callback/redirect URI unless `AUTH_URL` is set explicitly.
2. **Admin access** to both Mitch‑Risk and your IdP.
3. **Know your redirect URI:**

| Integration | Callback URL |
|---|---|
| Microsoft Entra ID | `https://YOUR_DOMAIN/api/auth/callback/microsoft-entra-id` |
| Google Workspace | `https://YOUR_DOMAIN/api/auth/callback/google` |
| Custom OIDC | `https://YOUR_DOMAIN/api/auth/callback/oidc` |

4. **Required scopes:** `openid`, `profile`, `email`. The provider must return `sub` (stable ID), `email`, and `name`. Google and Custom OIDC must also return `email_verified: true`; set the provider to verify addresses before enabling SSO.

## In-app setup (all providers)

1. Sign in as Admin and open **Admin → Sign-in**
2. Fill in fields for your provider (see sections below)
3. Set **Default role for new SSO users** (e.g. Reviewer). Choosing **None (no auto-provisioning)** leaves it blank and disables just-in-time provisioning.
4. Set **Restrict to domain** - required for Entra ID and before new users can be provisioned.
5. Click **Save SSO**
6. Sign out and confirm the provider button appears, then test a login
7. (Optional) enable **Disable email/password sign-in** — **generate a break-glass URL first**

## Microsoft Entra ID

1. **Azure Portal → Microsoft Entra ID → App registrations → New registration**
   - Name: `Mitch‑Risk`
   - Redirect URI: Web, `https://YOUR_DOMAIN/api/auth/callback/microsoft-entra-id`
2. Copy the **Application (client) ID**
3. **Certificates & secrets → New client secret** — copy the Value
4. In Mitch‑Risk **Admin → Sign-in → Microsoft Entra ID**: tick Enabled, paste Client ID and Client secret, Save

> The built-in Entra integration is strictly tenant-pinned. Set `AUTH_MICROSOFT_ENTRA_ID_ISSUER=https://login.microsoftonline.com/<tenant-guid>/v2.0` in the deployment environment (the Compose templates forward it to the app container) before enabling Microsoft Entra ID. `<tenant-guid>` must be the directory/tenant ID in 8-4-4-4-12 hex GUID form (case is normalized to lowercase for OIDC discovery); domain-name tenants such as `contoso.onmicrosoft.com`, shared issuers (`common`, `organizations`, `consumers`), and malformed URLs are rejected. Without a pinned issuer the provider is not registered and cannot be enabled in Admin → Sign-in. If an existing deployment already has local sign-in disabled and upgrades without setting the issuer, local sign-in remains disabled until the issuer is configured or a break-glass URL is used. **Restrict to domain is still required for Entra sign-in**; set it to your tenant's email domain, or use **Custom OIDC** with your tenant issuer `https://login.microsoftonline.com/<tenant-guid>/v2.0`. Entra never auto-links to an existing local account by email.

## Google Workspace

1. **Google Cloud Console → APIs & Services → Credentials → Create OAuth client ID**
2. Configure OAuth consent screen (Internal user type keeps it to your Workspace)
3. Application type: **Web application**, redirect URI: `https://YOUR_DOMAIN/api/auth/callback/google`
4. In Mitch‑Risk **Admin → Sign-in → Google Workspace**: tick Enabled, paste Client ID and Client secret, Save
5. To limit sign-in to your company, set **Restrict to domain**

## Custom OIDC

Use for any OpenID Connect provider (Auth0, Keycloak, Authentik, Authelia, VoidAuth, Okta, etc.).

**Finding your Issuer URL:** it's the base URL hosting your provider's discovery document. Verify by opening `<ISSUER>/.well-known/openid-configuration` — it must return JSON with a matching `issuer` value.

**In-app fields:**
- **Enabled**: ticked
- **Provider display name**: login button text (e.g. "Company SSO")
- **Issuer URL**: from discovery document. Must be a public `https://` URL without username/password, query string, or fragment; loopback, private, link-local, and internal hostnames are rejected when saving and when resolving DNS.
- **Client ID / Client secret**: from your IdP's application/client

Custom OIDC never links an identity to an existing local account by email. Existing local users keep using their password (or another linked SSO provider), and new users are provisioned only when **Restrict to domain** and **Default role for new SSO users** are configured.

### Provider-specific notes

**Auth0**: Regular Web Application, Issuer = `https://YOUR_TENANT.<region>.auth0.com/`

**Keycloak**: Confidential OpenID Connect client, Issuer = `https://KEYCLOAK_HOST/realms/YOUR_REALM`

**Authentik**: OAuth2/OpenID Provider → Application (Confidential), per-app issuer

**Authelia**: OIDC client with `redirect_uris: https://YOUR_DOMAIN/api/auth/callback/oidc`

**VoidAuth**: OIDC client, standard callback + Issuer URL

**Okta**: OIDC Web Application, Issuer = `https://YOUR_ORG.okta.com`

**Other OIDC providers**: Register a confidential web client with the same callback URI and scopes.

## SSO-only mode + break-glass

Once at least one provider works:

1. **Admin → Sign-in → Break-glass → Generate break-glass URL** — copy and store securely (shown once). The URL carries the token after `#` (never sent to servers or access logs); the token expires in 24 hours and is consumed by the first successful local sign-in. Existing `?breakGlass=` URLs from older versions must be regenerated.
2. Tick **Disable email/password sign-in** and Save
3. Login page now shows only SSO buttons. The credentials callback also rejects password sign-in, so the restriction cannot be bypassed by posting directly to `/api/auth/callback/credentials`. Local login remains available only at the break-glass URL; if the SSO configuration later becomes invalid, local sign-in stays disabled (fail-closed) and you recover with a break-glass URL or by fixing the provider configuration.

## Troubleshooting

| Symptom | Likely cause |
|---|---|
| `redirect_uri mismatch` | URI at IdP must exactly match `https://YOUR_DOMAIN/api/auth/callback/<provider>` — check https, host, no trailing slash. Confirm `APP_URL` |
| Redirect shows `localhost:3000` | In production, Auth.js is deriving the wrong host. Set `APP_URL` to your public HTTPS origin (it feeds `AUTH_URL`), or set `AUTH_URL` explicitly. In development, set `AUTH_URL` explicitly only if you need to pin the origin |
| Button doesn't appear | Provider not enabled, a required field is blank (Custom OIDC needs both Issuer URL and Client ID), or the Custom OIDC issuer is not a public HTTPS URL |
| Discovery error (OIDC) | Issuer URL wrong. Verify `.well-known/openid-configuration` returns valid JSON |
| Login succeeds at IdP but bounces back | Domain restriction mismatch, unverified email (`email_verified` is false or missing for Google/OIDC), no `email` claim, or an unknown user when **Restrict to domain** or the default role is unset |
| Cookies not set behind proxy | Reverse proxy must forward `X-Forwarded-Proto: https`. See Deployment → Reverse Proxy |
| New SSO user has wrong permissions | Received the default role for new SSO users. Adjust it or change user's role under Admin → Users |
| Locked out after SSO-only | Use break-glass URL to sign in locally, then fix SSO config |
