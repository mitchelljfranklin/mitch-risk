# API — Vendors

Manage vendor records, scores, exports, and sub-resources.

## Endpoints

| Method | Path | Permission | Purpose |
|--------|------|------------|---------|
| `GET` | `/api/vendors/{vendorId}/report` | `vendors:view` (+ `assessments:view` for assessment sections) | Download vendor risk profile PDF ([Reports](./reports)) |
| `GET` | `/api/vendors/{vendorId}/frameworks/{frameworkId}/report` | `vendors:view` and `assessments:view` | Download vendor framework compliance PDF ([Reports](./reports)) |
| `GET` | `/api/v1/vendors` | `vendors:view` | List vendors (paginated), with optional `?query=`, `?tier=`, `?tag=`, `?externalId=`, `?sort=`, `?page=`, and `?pageSize=` filters |
| `GET` | `/api/v1/vendors/external/{externalId}` | `vendors:view` (+ `assessments:view` for `assessments`/`history`) | Look up a vendor by its external ID (404 if not found) |
| `POST` | `/api/v1/vendors/import` | `vendors:create` | Create a vendor from a JSON body (accepts optional `ownerId`) |
| `GET` | `/api/v1/vendors/{id}` | `vendors:view` (+ `assessments:view` for `assessments`/`history`) | Get vendor detail |
| `PUT` | `/api/v1/vendors/{id}` | `vendors:edit` | Update vendor profile |
| `DELETE` | `/api/v1/vendors/{id}` | `vendors:delete` | Delete vendor (cascades to assessments and files) |
| `GET` | `/api/v1/vendors/{id}/score` | `vendors:view` (+ `assessments:view` for `assessmentCount`/`latestScore`) | Get vendor score summary |
| `GET` | `/api/v1/vendors/{id}/export` | `vendors:view` (+ `assessments:view` for assessment/finding sections) | Export vendor as CSV |
| `GET` | `/api/v1/vendors/{id}/assessments` | `vendors:view` and `assessments:view` | List vendor's assessments (paginated) |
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

`page` defaults to 1; `pageSize` defaults to 25 and is capped at 1000. `sort` accepts `name` (default), `name-desc`, `score-asc`, `score-desc`, `tier`, `tier-desc`, `last-assessed`, or `assessments`. Invalid `tier` filter values are ignored.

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

Returns vendor profile fields (including `serviceDescription`, `dataSensitivity`, `contractRenewalDate`, `ownerId`, `owner`, and `attachments`), overall score and last assessed timestamp, domain compliance breakdown, and customer responsibility compliance. The `assessments` and `history` arrays are populated only when the caller also has **Assessments: view**; otherwise they are empty.

### Create Vendor

```bash
curl -X POST \
  -H "Authorization: Bearer mrk_<prefix>.<secret>" \
  -H "Content-Type: application/json" \
  -d '{"name":"Acme Corp","externalId":"ERP-V-001","contactName":"Jane Smith","contactEmail":"jane@acme.com","tier":"MEDIUM"}' \
  http://localhost:3000/api/v1/vendors/import
```

Optional fields include `ownerId` (must reference an existing user; unknown owners return `400`) and all vendor profile fields. A successful create is logged as `IMPORT_VENDOR` with API attribution.

### Update Vendor

```bash
curl -X PUT \
  -H "Authorization: Bearer mrk_<prefix>.<secret>" \
  -H "Content-Type: application/json" \
  -d '{"tier":"HIGH","dataSensitivity":"CONFIDENTIAL"}' \
  http://localhost:3000/api/v1/vendors/{vendor-id}
```

Omitted fields retain their existing values. `tags` must be an array of strings when supplied. The response returns the updated vendor record; `contractRenewalDate`, `lastAssessedAt`, `createdAt`, and `updatedAt` are ISO date-time strings.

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

Returns `id`, `name`, `tier`, `overallScore`, `lastAssessedAt`, and `domainBreakdown`. `assessmentCount` (total assessments for the vendor) and `latestScore` are included only with **Assessments: view**.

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

Requires both **Vendors: view** and **Assessments: view**. Returns paginated entries with `vendorId` and `vendorName`, with optional `status`, `page`, and `pageSize` (default 25, max 1000).

### List Vendor's Certifications

```bash
curl -H "Authorization: Bearer mrk_<prefix>.<secret>" \
  http://localhost:3000/api/v1/vendors/{vendor-id}/certifications
```

Each entry includes `attachmentCount` and `attachments`; `issuedDate` and `expiresDate` are ISO date-time strings.

> Full request/response schemas are available in the Swagger UI at `/docs` on your running instance.
