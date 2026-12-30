# Reverse Proxy

Mitch‑Risk is designed to run behind a TLS-terminating reverse proxy (Caddy, nginx, Zoraxy, Azure Application Gateway, etc.). The app itself serves HTTP on port 3000 — the proxy handles HTTPS and forwards headers.

## TRUSTED_PROXY_COUNT

This environment variable controls how the client IP is resolved from `X-Forwarded-For`. Set it to the exact number of reverse-proxy hops in front of the app. The resolver splits and normalizes the `X-Forwarded-For` entries and selects the entry at index `max(0, entries.length - TRUSTED_PROXY_COUNT)`. With one proxy whose header contains only the client address, `1` selects that address; with two appending hops the header looks like `client, first-proxy`, and `2` selects `client`.

| Setup | Value | Explanation |
|-------|:-----:|-------------|
| Direct access (no proxy) | `0` | `X-Forwarded-For` is ignored. All clients share the `unknown` rate-limit/API-key IP bucket; allowed only outside production (production boot requires `TRUSTED_PROXY_COUNT` > 0 or `CLIENT_IP_HEADER`) |
| Single reverse proxy | `1` | The proxy appends/forwards one entry; with a single proxy the header normally contains just the client IP |
| CDN in front of proxy (2 hops) | `2` | Both the CDN and your proxy are trusted; selects the client entry from `client, first-proxy` |
| Azure Application Gateway | `1` | Single Azure hop |
| Azure Front Door + Gateway | `2` | Two Azure hops |

> **Incorrect `TRUSTED_PROXY_COUNT`** means the client IP can be spoofed by sending a forged `X-Forwarded-For` header. This affects rate limiting and API key IP allowlisting.
>
> In production the app refuses to boot if both `TRUSTED_PROXY_COUNT` is `0` and `CLIENT_IP_HEADER` is unset, preventing all clients from collapsing into one shared `unknown` bucket. Compose templates default `TRUSTED_PROXY_COUNT` to `1`; set it to your real proxy hop count (or set `CLIENT_IP_HEADER`). Outside production an unset value still falls back to `0` / `unknown`.

## Required Headers

Your proxy **must forward** these headers:

| Header | Purpose |
|--------|---------|
| `Host` / `X-Forwarded-Host` | Public hostname for auth callbacks, cookie domain, and Server Action origin checks |
| `X-Forwarded-Proto` | `https` — so auth issues Secure cookies |
| `X-Forwarded-For` | Client IP for rate limiting and API key allowlisting |

## Server Actions and the Host Header

Next.js rejects Server Action POSTs when the browser's `Origin` host does not match the app host, which it takes from `X-Forwarded-Host` (preferred) or `Host`. Forwarding the public hostname in both `Host` and `X-Forwarded-Host`, as the Caddy and nginx configurations below do, satisfies this check with no origin allowlist needed. `APP_URL` does not affect this check.

If your proxy cannot preserve the public host (for example it rewrites `Host` to the internal upstream name and does not set `X-Forwarded-Host`), add the browser-visible host to `experimental.serverActions.allowedOrigins` in `next.config.ts` and rebuild. Including a non-default port is required (for example `risk.example.com:8443`). Otherwise dashboard forms and other writes fail with `Invalid Server Actions request` in the server log and a 500 response in the browser.

When serving on a non-default port, make sure the host headers preserve it (in nginx use `$http_host` instead of `$host`), because the browser `Origin` header includes the port.

In development, Next.js also blocks HMR and dev-only resources requested from non-local hostnames. The app adds the `APP_URL` hostname to `allowedDevOrigins` automatically, so a local proxy at your `APP_URL` host works; if you use a different hostname (for example a tunnel), add it to `allowedDevOrigins` in `next.config.ts` and restart the dev server.

## Request Body Limits and Timeouts

The app applies two different body ceilings:

- **Server Actions and proxied page routes:** capped at **25 MB** (the fixed 20 MB attachment limit plus multipart overhead). This covers admin, vendor, certification, and Trust Center uploads and prevents public `/login`, `/setup`, `/reset-password`, and `/portal/...` Server Actions from receiving the 100 MB portal allowance.
- **Portal evidence uploads:** `POST /api/portal/<token>/evidence` is an API route excluded from the Next proxy body buffer. It validates rate limits, token/password access, and portal editability before reading the body, then enforces the configured `maxUploadMb` (default 20 MB, hard maximum 100 MB) plus 5 MB multipart overhead while reading the stream.

Configure the reverse proxy to enforce these limits and allow slow uploads to finish:

- Set the default request body limit to **25 MB** for proxied page/Server Action routes. Set `/api/portal/` to **105 MB** if `maxUploadMb` can reach 100 MB (or `maxUploadMb + 5 MB` if you lower it, e.g. **25 MB** for the default 20 MB setting).
- Set request-body, upstream-read, and upstream-send timeouts to at least **300 seconds** so large uploads on slower connections do not fail halfway.
- Apply equivalent body-size and timeout limits at any CDN, ingress, or load balancer in front of the app, and consider concurrency limits for `/api/portal/`.

## Caddy

Caddy forwards all `X-Forwarded-*` headers automatically. This config caps ordinary requests at 25 MB while allowing the portal upload endpoint up to 105 MB (adjust to your `maxUploadMb` setting) and extends the body/response timeouts:

```caddy
{
    servers {
        timeouts {
            read_body 300s
            write 300s
        }
    }
}

risk.example.com {
    @portal_uploads path /api/portal/*
    handle @portal_uploads {
        request_body {
            max_size 105MB
        }
        reverse_proxy app:3000
    }
    handle {
        request_body {
            max_size 25MB
        }
        reverse_proxy app:3000
    }
}
```

Set `TRUSTED_PROXY_COUNT=1`.

## nginx

```nginx
server {
    listen 443 ssl;
    server_name risk.example.com;

    # Default cap covers non-portal Server Actions and attachments (20 MB
    # fixed limit plus multipart overhead).
    client_max_body_size 25m;
    client_body_timeout 300s;
    proxy_read_timeout 300s;
    proxy_send_timeout 300s;

    ssl_certificate     /etc/ssl/certs/risk.example.com.pem;
    ssl_certificate_key /etc/ssl/private/risk.example.com.key;

    proxy_set_header Host $http_host;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_set_header X-Forwarded-Host $http_host;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;

    # Portal evidence uploads: maxUploadMb (default 20 MB, hard max 100 MB)
    # plus 5 MB multipart overhead.
    location /api/portal/ {
        client_max_body_size 105m;
        proxy_pass http://app:3000;
    }

    location / {
        proxy_pass http://app:3000;
    }
}
```

> nginx defaults to a **1 MB** request body, which silently breaks evidence and trust-center uploads. Keep the default at 25 MB and raise `/api/portal/` only as much as your configured portal upload limit requires. Caddy has no default request-body limit; configure an equivalent limit on other proxies and ingress controllers.

Set `TRUSTED_PROXY_COUNT=1`.

## Custom CLIENT_IP_HEADER

If your proxy or CDN sets a dedicated single-IP header, use `CLIENT_IP_HEADER` instead of `X-Forwarded-For`:

| Proxy/CDN | Header |
|-----------|--------|
| Cloudflare | `CF-Connecting-IP` |
| Azure Front Door | `X-Azure-ClientIP` |
| AWS CloudFront | `CloudFront-Viewer-Address` (first value) |

```env
CLIENT_IP_HEADER=cf-connecting-ip
```

When `CLIENT_IP_HEADER` is set, it takes priority over `X-Forwarded-For` resolution. Leave it unset to use `X-Forwarded-For` (resolved via `TRUSTED_PROXY_COUNT`).

## Security Notes

- **Never expose port 3000 publicly.** All traffic should go through the proxy.
- The app does **not** set HSTS — your proxy should handle that.
- The app uses `trustHost: true` in Auth.js, deriving origin and protocol from forwarded headers. In production `AUTH_URL` defaults to `APP_URL` (unless set explicitly), pinning OAuth callback and redirect origins to your public HTTPS URL; set `APP_URL` to your public HTTPS URL so portal links and auth callbacks are correct. In development `AUTH_URL` stays unset unless you set it explicitly, so the dev server follows the host/port you actually opened (localhost, LAN IP, or a local proxy) even when `APP_URL` points at a deployment.
- If auth callbacks or portal links are pointing at `localhost`, verify `APP_URL` is set correctly and your proxy forwards the required headers.
