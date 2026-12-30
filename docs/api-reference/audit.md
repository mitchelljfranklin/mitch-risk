# API — Audit

Query the audit log with pagination, filtering, and CSV export.

## Endpoints

| Method | Path | Permission | Purpose |
|--------|------|------------|---------|
| `GET` | `/api/v1/audit` | `audit:view` | Query audit log |

### Query Parameters

| Parameter | Type | Description |
|-----------|------|-------------|
| `page` | number | Page number for pagination (default 1) |
| `pageSize` | number | Results per page (default 10, maximum 100; JSON only) |
| `action` | string | Filter by action type (e.g. `LOGIN`, `CREATE_VENDOR`) |
| `userId` | string | Filter by user ID |
| `fromDate` | ISO 8601 | Entries on or after this date |
| `toDate` | ISO 8601 | Entries on or before this date |
| `format` | string | Set to `csv` for CSV export instead of JSON (exports every matching row up to 100,000; paging is ignored) |

### Supported Action Types

Common action filters include: `LOGIN`, `CREATE_VENDOR`, `UPDATE_VENDOR`, `DELETE_VENDOR`, `CREATE_ASSESSMENT`, `DELETE_ASSESSMENT`, `SEND_ASSESSMENT`, `REVIEW_DECISION`, `FINALIZE_ASSESSMENT`, `CREATE_TEMPLATE`, `UPDATE_TEMPLATE`, `DELETE_TEMPLATE`, `CREATE_USER`, `DISABLE_USER`, `ENABLE_USER`, `CHANGE_ROLE`, `RESET_PASSWORD`, `DELETE_USER`, `UPDATE_SETTINGS`, `API_KEY_CREATED`, `API_KEY_REVOKED`, `API_KEY_ENABLED`, `API_KEY_DELETED`, `CREATE_ROLE`, `UPDATE_ROLE`, `DELETE_ROLE`, `CREATE_FRAMEWORK`, `DELETE_FRAMEWORK`, `ADD_COMMENT`, `UPDATE_FINDING`, `UPDATE_TRUST_CENTER`, and more.

In the JSON response, each audit entry includes the user, action, entity type, entity ID, timestamp, and optional metadata JSON. Metadata records non-sensitive context: changed field names and safe before/after values for entity edits (passwords, secrets and attachments are recorded by field name only, and role permission changes list permission keys); changed keys for settings edits; the client IP address, browser user agent, identity provider and `breakGlass: true` flag for `LOGIN`; and `via: "reset_link"` for self-service `RESET_PASSWORD` entries.

## Examples

### List Recent Audit Entries

```bash
curl -H "Authorization: Bearer mrk_<prefix>.<secret>" \
  http://localhost:3000/api/v1/audit
```

### Filter by Action and Date

```bash
curl -H "Authorization: Bearer mrk_<prefix>.<secret>" \
  "http://localhost:3000/api/v1/audit?action=DELETE_VENDOR&fromDate=2026-06-01"
```

### Paginate

```bash
curl -H "Authorization: Bearer mrk_<prefix>.<secret>" \
  "http://localhost:3000/api/v1/audit?page=2"
```

### Export as CSV

```bash
curl -H "Authorization: Bearer mrk_<prefix>.<secret>" \
  "http://localhost:3000/api/v1/audit?format=csv" \
  --output audit-log.csv
```

The CSV export has six English-labelled columns — Date, User, Action, Entity, Details and Client — matching the admin audit table. It is a human-readable summary, not a lossless copy of the data: entity IDs, the raw metadata JSON object and metadata fields without a dedicated display row are omitted. Role permission changes include the full permission-key list in the Details column. Use the JSON response (omit `format=csv`) when you need entity IDs, the raw `action` code or the complete metadata JSON. The API CSV is always in English regardless of the instance language; the Admin audit screen's **Current page** CSV export follows the user's interface locale, while its **All results** export uses this API endpoint and stays in English.

> Full request/response schemas are available in the Swagger UI at `/docs` on your running instance.
