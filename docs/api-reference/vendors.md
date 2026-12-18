# API — Vendors

Manage vendor records, scores, exports, and sub-resources.

## Endpoints

| Method | Path | Permission | Purpose |
|--------|------|------------|---------|
| `GET` | `/api/vendors/{vendorId}/report` | `vendors:view` (+ `assessments:view` for assessment sections) | Download vendor risk profile PDF ([Reports](./reports)) |
| `GET` | `/api/vendors/{vendorId}/frameworks/{frameworkId}/report` | `vendors:view` | Download vendor framework compliance PDF ([Reports](./reports)) |
| `GET` | `/api/v1/vendors` | `vendors:view` | List vendors (paginated), with optional `?query=`, `?tier=`, `?tag=`, `?externalId=`, `?page=`, and `?pageSize=` filters |
| `GET` | `/api/v1/vendors/external/{externalId}` | `vendors:view` | Look up a vendor by its external ID (404 if not found) |
| `POST` | `/api/v1/vendors/import` | `vendors:create` | Create a vendor from a JSON body (accepts optional `ownerId`) |
| `GET` | `/api/v1/vendors/{id}` | `vendors:view` | Get vendor detail |
| `PUT` | `/api/v1/vendors/{id}` | `vendors:edit` | Update vendor profile |
| `DELETE` | `/api/v1/vendors/{id}` | `vendors:delete` | Delete vendor (cascades to assessments and files) |
| `GET` | `/api/v1/vendors/{id}/score` | `vendors:view` | Get vendor score summary |
| `GET` | `/api/v1/vendors/{id}/export` | `vendors:view` | Export vendor as CSV |
| `GET` | `/api/v1/vendors/{id}/assessments` | `vendors:view` | List vendor's assessments |
| `GET` | `/api/v1/vendors/{id}/certifications` | `vendors:view` | List vendor's certifications |

## Examples

### List All Vendors

```bash
curl -H "Authorization: Bearer mrk_<prefix>.<secret>" \
  http://localhost:3000/api/v1/vendors
```

The response is paginated:

```json
{ "entries": [], "page": 1, "pageSize": 25, "totalCount": 0 }
```

`page` defaults to 1; `pageSize` defaults to 25 and is capped at 1000.

> **Breaking change:** earlier releases returned a bare array from this endpoint. Clients must read the `entries` property and use `page`/`pageSize` to iterate.

### Search Vendors

```bash
curl -H "Authorization: Bearer mrk_<prefix>.<secret>" \
  "http://localhost:3000/api/v1/vendors?query=aws&tier=HIGH"
```

### Look up by external ID

```bash
curl -H "Authorization: Bearer mrk_<prefix>.<secret>" \
  http://localhost:3000/api/v1/vendors/external/ERP-V-001
```

The `externalId` filter is an exact match — it returns the single vendor (if any) carrying that reference. You can also query `?externalId=` on the list endpoint, which returns a paginated result with at most one entry.

`contractValue` and `geographicRisk` accept `NONE`, `LOW`, `MEDIUM`, or `HIGH`; invalid values are rejected with `400`.

### Get Vendor Detail

```bash
curl -H "Authorization: Bearer mrk_<prefix>.<secret>" \
  http://localhost:3000/api/v1/vendors/{vendor-id}
```

### Create Vendor

```bash
curl -X POST \
  -H "Authorization: Bearer mrk_<prefix>.<secret>" \
  -H "Content-Type: application/json" \
  -d '{"name":"Acme Corp","externalId":"ERP-V-001","contactName":"Jane Smith","contactEmail":"jane@acme.com","tier":"MEDIUM"}' \
  http://localhost:3000/api/v1/vendors/import
```

### Update Vendor

```bash
curl -X PUT \
  -H "Authorization: Bearer mrk_<prefix>.<secret>" \
  -H "Content-Type: application/json" \
  -d '{"tier":"HIGH","dataSensitivity":"CONFIDENTIAL"}' \
  http://localhost:3000/api/v1/vendors/{vendor-id}
```

### Delete Vendor

```bash
curl -X DELETE \
  -H "Authorization: Bearer mrk_<prefix>.<secret>" \
  http://localhost:3000/api/v1/vendors/{vendor-id}
```

### Get Vendor Score

```bash
curl -H "Authorization: Bearer mrk_<prefix>.<secret>" \
  http://localhost:3000/api/v1/vendors/{vendor-id}/score
```

### Export Vendor as CSV

```bash
curl -H "Authorization: Bearer mrk_<prefix>.<secret>" \
  http://localhost:3000/api/v1/vendors/{vendor-id}/export
```

Returns a UTF-8 CSV with a byte-order mark. This human-readable multi-section export is not re-importable by the vendor CSV importer. With **Assessments: view**, it contains six sections: a summary block (vendor profile fields, overall score, inherent risk, residual band, trend, last assessed and next review dates, open findings summary, and responsibility compliance progress), **Assessments** (including recurrence and next run), **Certifications**, **Customer Responsibility**, **Framework Coverage**, and **Findings**. Without **Assessments: view**, assessment- and finding-derived rows/sections (trend, next review, open findings, Assessments, Framework Coverage, Findings) are omitted, leaving the summary, Certifications, and Customer Responsibility. Tier, data sensitivity, contract value, and geographic risk use readable labels and dates use `YYYY-MM-DD`. See [Vendor Export](../user-guides/vendors#vendor-export-csv) for field-level details.

### List Vendor's Assessments

```bash
curl -H "Authorization: Bearer mrk_<prefix>.<secret>" \
  http://localhost:3000/api/v1/vendors/{vendor-id}/assessments
```

### List Vendor's Certifications

```bash
curl -H "Authorization: Bearer mrk_<prefix>.<secret>" \
  http://localhost:3000/api/v1/vendors/{vendor-id}/certifications
```

> Full request/response schemas are available in the Swagger UI at `/docs` on your running instance.
