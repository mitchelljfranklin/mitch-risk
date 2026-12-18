# API — Findings

List and update findings across all assessments.

## Endpoints

| Method | Path | Permission | Purpose |
|--------|------|------------|---------|
| `GET` | `/api/v1/findings` | `assessments:view` | List findings with filters |
| `PATCH` | `/api/v1/findings/{id}` | `assessments:review` | Update finding status |
| `GET` | `/api/reports/risk-register` | `assessments:view` | Download risk register PDF ([Reports](./reports)) |

### Query Parameters — List

| Parameter | Type | Description |
|-----------|------|-------------|
| `status` | string | Filter by status (`OPEN`, `REMEDIATED`, `RISK_ACCEPTED`) |
| `severity` | string | Filter by severity (`CRITICAL`, `HIGH`, `MEDIUM`, `LOW`) |
| `vendorId` | string | Filter by vendor ID |
| `sort` | string | Sort order: `priority` (default), `newest`, or `severity` |
| `page` | number | Page number (default 1) |
| `pageSize` | number | Results per page (default 20, maximum 100) |

### Request Body — Update Status

```json
{
  "status": "REMEDIATED"
}
```

A JSON body with `status` set to `REMEDIATED` or `RISK_ACCEPTED`. An optional `resolutionNote` can be included.

## Examples

### List All Findings

```bash
curl -H "Authorization: Bearer mrk_<prefix>.<secret>" \
  http://localhost:3000/api/v1/findings
```

### Filter Open Critical Findings

```bash
curl -H "Authorization: Bearer mrk_<prefix>.<secret>" \
  "http://localhost:3000/api/v1/findings?status=OPEN&severity=CRITICAL"
```

### Filter by Vendor

```bash
curl -H "Authorization: Bearer mrk_<prefix>.<secret>" \
  "http://localhost:3000/api/v1/findings?vendorId={vendor-id}"
```

### Update Finding Status

```bash
curl -X PATCH \
  -H "Authorization: Bearer mrk_<prefix>.<secret>" \
  -H "Content-Type: application/json" \
  -d '{"status":"REMEDIATED"}' \
  http://localhost:3000/api/v1/findings/{finding-id}
```

```bash
curl -X PATCH \
  -H "Authorization: Bearer mrk_<prefix>.<secret>" \
  -H "Content-Type: application/json" \
  -d '{"status":"RISK_ACCEPTED"}' \
  http://localhost:3000/api/v1/findings/{finding-id}
```

Each finding in the list includes its vendor and assessment references, control codes, severity, status, created/resolved dates, resolver, resolution note, the source question's `expectedAnswer` when available, and `openDays` so clients can reproduce the register's open-age label.

> Full request/response schemas are available in the Swagger UI at `/docs` on your running instance.
