# OpenAPI / Swagger

The full OpenAPI 3.0 specification is maintained in
[`lib/openapi.json`](https://github.com/mitchelljfranklin/mitch-risk/blob/master/lib/openapi.json)
(the canonical source) and mirrored to
[`docs/public/openapi.json`](https://github.com/mitchelljfranklin/mitch-risk/blob/master/docs/public/openapi.json)
for this documentation site. It is also available at `/api/docs` on any running Mitch‑Risk instance (requires authentication with `api:manage` permission).

## Interactive documentation

Navigate to `/docs` on your deployed instance for an interactive Swagger UI where you can
explore every endpoint, see request/response schemas, and try API calls directly.

> The Swagger UI requires a running Mitch‑Risk instance — it is not available in these
> static documentation pages. Start your instance and visit `/docs` to try the API live.

## OpenAPI Spec

You can view or download the raw OpenAPI 3.0 spec:

- [openapi.json](/openapi.json) (bundled with these docs)
- [lib/openapi.json](https://github.com/mitchelljfranklin/mitch-risk/blob/master/lib/openapi.json) (source in the repository)

## Endpoints

The REST API v1 covers:

| Resource | Operations |
|----------|-----------|
| Vendors | List, get (by id or external ID), create/import, update, delete, export, score, assessments, certifications |
| Assessments | List, CSV export, get (full detail with responses, evidence, and findings), PDF/evidence-pack reports |
| Templates | Export template JSON (re-importable via the Templates UI) |
| Findings | List, update status |
| Frameworks | List, get (with controls), delete |
| Dashboard | Portfolio summary metrics, portfolio PDF |
| Reports | PDF report downloads (scoped by caller permissions) |
| Audit | Paginated audit log (JSON or CSV) |
| Files | Authenticated evidence and attachment downloads |
| Trust Center | Public published documents and images |
| Automation | `/api/cron/run` external scheduler trigger |

Authentication is via session cookie (web login) or Bearer token (API key). See the [API Overview](./overview) for rate limits, permissions, and error handling.

> The API surface focuses on read/export access and vendor/finding/framework write operations. Template authoring, customer-responsibility action management, user/role administration, and Trust Center content management remain web-UI workflows unless an endpoint is listed above.

See the [API Overview](./overview) for getting started.
