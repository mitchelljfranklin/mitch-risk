# API Reference

The Mitch‑Risk REST API provides programmatic access to vendors, assessments, findings, frameworks, dashboard metrics, and audit logs.

## Base URL

All API endpoints are under `/api/v1/`:

```
http://localhost:3000/api/v1/
```

In production, use your deployment URL:

```
https://risk.example.com/api/v1/
```

## Authentication

Two authentication methods are supported:

### 1. Session Cookie (Browser)

When logged into the web dashboard, your Auth.js session cookie is automatically sent with requests. No additional headers needed. Useful for testing from the browser console.

### 2. API Key (Bearer Token)

Generate an API key in **Admin → API**. Include it as a Bearer token:

```
Authorization: Bearer mrk_<prefix>.<secret>
```

**Key format:** `mrk_<8-hex-prefix>.<48-hex-secret>`

API keys can be created with **full access** (a snapshot of the creator's current permissions) or **scoped** to a specific subset of permissions (e.g., read-only audit access). A key can never carry permissions its creator did not hold at creation time. After creation, a key's permissions remain fixed even if the creator's role changes, and the key survives deletion of the creating user.

> **Important:** The full key is shown **only once** at creation. Copy it immediately — only the key prefix is displayed afterward.

## Error Format

All errors use a consistent JSON envelope:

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
| `429` | Rate limit exceeded; retry after the `Retry-After` header (seconds) |
| `500` | Internal server error (generic message, no details leaked) |

Unexpected errors always return a generic 500 — no stack traces or internal state are exposed.

## Endpoint Summary

| Group | Methods | Description |
|-------|---------|-------------|
| [Vendors](./vendors) | GET, POST, PUT, DELETE | Vendor CRUD, score, export, sub-resources |
| [Assessments](./assessments) | GET | Assessment list and detail |
| [Findings](./findings) | GET, PATCH | Findings list and status updates |
| [Frameworks](./frameworks) | GET, DELETE | Framework list, detail with controls, and delete |
| [Dashboard](./dashboard) | GET | Portfolio metrics aggregation |
| [Reports](./reports) | GET | PDF report downloads (scoped by caller permissions) |
| [Audit](./audit) | GET | Audit log query with pagination and filters |

## Full Documentation

Interactive Swagger UI with request/response schemas is available at:

```
https://risk.example.com/docs
```

The OpenAPI 3.0 specification is maintained in `lib/openapi.json` (canonical) and `docs/public/openapi.json` (the documentation-site mirror, kept identical) and powers the Swagger UI.
