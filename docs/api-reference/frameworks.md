# API — Frameworks

List, view, and delete compliance frameworks with control mappings.

## Endpoints

| Method | Path | Permission | Purpose |
|--------|------|------------|---------|
| `GET` | `/api/v1/frameworks` | `frameworks:view` | List all compliance frameworks |
| `GET` | `/api/v1/frameworks/{id}` | `frameworks:view` | Framework detail with controls |
| `DELETE` | `/api/v1/frameworks/{id}` | `frameworks:delete` | Delete a framework when no controls are mapped (409 otherwise) |
| `GET` | `/api/reports/frameworks` | `frameworks:view` + `assessments:view` | Download portfolio framework compliance and gaps PDF ([Reports](./reports)) |

### Query Parameters — Detail

| Parameter | Type | Description |
|-----------|------|-------------|
| `search` | string | Filter controls by code, title, domain, or guidance |

## Examples

### List All Frameworks

```bash
curl -H "Authorization: Bearer mrk_<prefix>.<secret>" \
  http://localhost:3000/api/v1/frameworks
```

Response includes framework name, version, description, and control count.

### Get Framework Detail

```bash
curl -H "Authorization: Bearer mrk_<prefix>.<secret>" \
  http://localhost:3000/api/v1/frameworks/{framework-id}
```

Returns the framework with its full control list: domain, code, title, guidance, and `isSharedResponsibility` for each control.

### Search Controls in a Framework

```bash
curl -H "Authorization: Bearer mrk_<prefix>.<secret>" \
  "http://localhost:3000/api/v1/frameworks/{framework-id}?search=access"
```

Returns the framework with only controls matching the search string in their code, title, domain, or guidance.

### Delete a Framework

```bash
curl -X DELETE -H "Authorization: Bearer mrk_<prefix>.<secret>" \
  http://localhost:3000/api/v1/frameworks/{framework-id}
```

Deleting a framework is blocked with `409 Conflict` while any of its controls is mapped to a template question; unmap those questions first. Once unmapped, deletion permanently removes the framework and all its controls. Responsibility actions for that framework name are reconciled against any remaining shared-control version; actions whose controls are no longer shared (or have no remaining framework version) are deleted with their attachments and stored evidence. Existing assessments and findings are not affected — the scoring engine handles missing control references gracefully. Returns `204 No Content` on success.

> Full request/response schemas are available in the Swagger UI at `/docs` on your running instance.
