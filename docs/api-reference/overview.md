# API Reference

The Mitch‑Risk REST API provides programmatic access to vendors, assessments, findings, frameworks, dashboard metrics, and audit logs.

## Base URL

REST v1 endpoints live under `/api/v1/`:

```
http://localhost:3000/api/v1/
```

In production, use your deployment URL:

```
https://risk.example.com/api/v1/
```

Additional authenticated endpoints (PDF reports, CSV exports, templates, files/attachments, and the cron trigger) live under `/api/...` outside the `/v1/` prefix; see the endpoint groups below and Swagger UI for their paths.

## Authentication

Two authentication methods are supported:

### 1. Session Cookie (Browser)

When logged into the web dashboard, your Auth.js session cookie is automatically sent with requests. No additional headers needed. Useful for testing from the browser console. When a session cookie is present it takes precedence over a Bearer token.

### 2. API Key (Bearer Token)

Generate an API key in **Admin → API**. Include it as a Bearer token:

```
Authorization: Bearer mrk_<prefix>.<secret>
```

**Key format:** `mrk_<8-hex-prefix>.<48-hex-secret>`

API keys can be created with **full access** (a snapshot of the creator's current permissions) or **scoped** to a specific subset of permissions (e.g., read-only audit access). A key can never carry permissions its creator did not hold at creation time, and its effective permissions are intersected with the creator's current role permissions on every request. Disabling or deleting a user disables their API keys, and a key whose creator is disabled or missing is rejected.

> **Important:** The full key is shown **only once** at creation. Copy it immediately — only the key prefix is displayed afterward.

## Rate Limits

Authenticated API requests are rate-limited per minute in memory:

- **API keys:** requests are rate-limited per key prefix (`rateLimitPerMin`, or the built-in default of 30/min), so keys sharing a prefix share a bucket. Failed authentication attempts are tracked in separate per-IP, per-IP+prefix, and per-IP cached-prefix buckets, and cached valid prefixes skip the general per-IP failed-attempt precheck so failed attempts do not consume a valid key's quota. Keys can also be restricted to allowed IPv4/IPv6 addresses or CIDR ranges.
- **Browser sessions:** session-authenticated API calls share a per-user limit using the built-in default. Binary media downloads (`/api/files/{evidenceId}` and `/api/attachments/{attachmentId}`) are exempt from the session API limiter so inline previews are not interrupted by preview volume.
- **PDF reports:** additionally limited to 10 reports per minute per user or API key.

A `429` response includes a `Retry-After` header with the remaining seconds until the window resets.

## Error Format

API routes return a consistent JSON envelope:

```json
{
  "error": "Human-readable error description"
}
```

| Status Code | Meaning |
|:-----------:|---------|
| `200` | Success |
| `400` | Invalid request (bad parameters, validation failure) |
| `401` | Missing or invalid authentication |
| `403` | Authenticated but not authorized for this endpoint |
| `404` | Resource not found |
| `409` | Conflict (duplicate external ID, mapped framework cannot be deleted, or a cron run already in progress) |
| `429` | Rate limit exceeded; retry after the `Retry-After` header (seconds) |
| `500` | Internal server error (generic message, no details leaked) |

Unexpected errors always return a generic 500 — no stack traces or internal state are exposed.

## Endpoint Summary

| Group | Methods | Description |
|-------|---------|-------------|
| [Vendors](./vendors) | GET, POST, PUT, DELETE | Vendor CRUD/import, score, export, assessments, certifications |
| [Assessments](./assessments) | GET | Assessment list, CSV export, detail, and PDF reports |
| Templates | GET | Template JSON export (`/api/templates/{templateId}/export`) |
| [Findings](./findings) | GET, PATCH | Findings list and status updates |
| [Frameworks](./frameworks) | GET, DELETE | Framework list, detail with controls, and delete |
| [Dashboard](./dashboard) | GET | Portfolio metrics aggregation and portfolio PDF |
| [Reports](./reports) | GET | PDF report downloads (scoped by caller permissions) |
| [Audit](./audit) | GET | Audit log query with pagination and filters |
| Files | GET | Authenticated evidence and attachment downloads |
| Trust Center | GET | Public published documents and brand images |
| Automation | GET | `/api/cron/run` external scheduler trigger (`x-cron-secret`) |

## Full Documentation

Interactive Swagger UI with request/response schemas is available at:

```
https://risk.example.com/docs
```

The OpenAPI 3.0 specification is maintained in `lib/openapi.json` (canonical) and `docs/public/openapi.json` (the documentation-site mirror, kept identical) and powers the Swagger UI.
