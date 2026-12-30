# Vendors

Vendors are the third-party organisations you assess. The vendor record stores profile information, assessment history, certifications, attachments, and the overall risk score.

## Vendor Profile

| Field | Description |
|-------|-------------|
| **Name** | Vendor organisation name (required) |
| **External ID** | Optional reference ID from another system (e.g. an ERP or procurement code) |
| **Contact Name** | Primary contact person at the vendor |
| **Contact Email** | Email for assessment invites and reminders |
| **Website** | Vendor's public website URL |
| **Tier** | Risk tier: `LOW`, `MEDIUM`, `HIGH`, `CRITICAL` |
| **Data Sensitivity** | Classification of data shared: `PUBLIC`, `INTERNAL`, `CONFIDENTIAL`, `RESTRICTED` |
| **Service Description** | Description of the service or product provided |
| **Risk Owner** | Internal staff member responsible for this vendor |
| **Contract Renewal** | Date when the vendor contract is up for renewal |
| **Contract Value** | Relative contract value: `NONE`, `LOW`, `MEDIUM`, `HIGH` |
| **Geographic Risk** | Geographic risk level: `NONE`, `LOW`, `MEDIUM`, `HIGH` |
| **Tags** | Comma-separated labels for grouping and filtering (e.g. `saas, critical, finance`) |
| **Notes** | Free-form notes about the vendor relationship |
| **Overall Score** | Score of the latest scored assessment (0–100%) |

The overall score is automatically updated whenever an assessment for this vendor is submitted and scored. It is the score of the latest scored assessment, and portfolio averages use the mean of each vendor's latest scored assessment.

## Vendor List

The vendors list view shows all vendors in a table with columns for name, tier, and score. **Click any column header** to sort the table — click again to reverse the order. The sort dropdown in the filter bar offers name (A–Z / Z–A), tier (A–Z / Z–A), score (low → high / high → low), last assessed, and most assessments. Use the **View toggle** to switch between table rows and card layout; cards show a compact RAG score ring alongside tier and metadata.

Above the list, portfolio-wide summary cards (unaffected by list filters) show total vendors and additions this quarter, assessed versus never-assessed vendors, the portfolio average score compared with the previous quarter, and open findings with critical/high counts when present. The open findings card requires **Assessments: view**.

Your search, tier, and sort filters are preserved when you navigate into a vendor and back — the breadcrumb and back links remember your previous view. The same applies to the active tab on a vendor's detail page and the framework compliance view.

## Vendor detail

The vendor record opens with a compact header and action bar: **Compare** (requires **Assessments: view**), **New assessment** (requires **Assessments: create**), **Edit** (requires **Vendors: edit**), **Export CSV**, **Download PDF**, and a **More actions** menu containing **Delete** (requires **Vendors: delete**). The header summarises the service, contact name and email, risk owner, tier badge, and tags.

The **Overview** tab contains:

- **KPI strip** — overall score ring, open findings with critical/high counts, assessment total with in-progress count, and last assessed date with next review. Open findings and assessment KPIs require **Assessments: view**; the grid reflows when those cards are hidden.
- **Risk profile band** — inherent risk level badge with tier and data sensitivity drivers, residual score and RAG band, trend direction across scored assessments, and a residual-score history chart for up to five scored assessments. The **Compare last two** link requires **Assessments: view**.
- **Two-column overview** — on the left: domain score breakdown, assessment history table, open findings preview (requires **Assessments: view**), and **Certifications & attestations**; on the right: **Vendor profile**, **Framework coverage**, and **Activity** (requires **Assessments: view**). Score and compliance bars use the configured RAG thresholds from **Admin → Scoring**; responsibility progress uses semantic status tokens.

Use the tabs to go deeper: **Overview** summarises the relationship; **Compliance** shows the vendor compliance, your compliance, and latest assessment cards, a **How these numbers differ** explanation, domain compliance bars grouped by framework with framework and domain control counts and the configured RAG threshold legend, framework compliance cards (latest scored assessment per mapped framework, with assessed controls and gaps) linking to each vendor framework page, and a **Your responsibilities** summary card; **Responsibilities** manages customer-owned controls and evidence with a summary sidebar and progress bar; **Findings** lists all vendor findings (requires **Assessments: view**); and **Assessments** shows the full assessment list and activity timeline (requires **Assessments: view**). Roles without **Assessments: view** see Overview (without score, assessment, finding, or compliance widgets), Compliance (only **Your compliance** and the **Your responsibilities** summary), and Responsibilities; vendor framework pages require **Assessments: view**.

Each vendor framework page shows a KPI strip (framework compliance, gaps, assessed controls, and the latest scored assessment covering that framework), a **How to read these results** note, a **Domain comparison** bar view by default with a **Radar** toggle, a status overview summarising controls by RAG status, and a **Control results** section listing every control grouped by domain with status, compliance percentage, and a link to the control detail and guidance.

## Certifications

Track vendor-held certifications with expiry monitoring:

| Field | Description |
|-------|-------------|
| **Name** | Certification name (e.g. "ISO 27001", "SOC 2 Type II") |
| **Issuer** | Certifying body or auditor |
| **Issued Date** | Date the certification was issued |
| **Expiry Date** | Date the certification expires |

Certifications with approaching expiry dates trigger notifications via cron:
- **30 days** before expiry
- **7 days** before expiry

Notices are sent to the vendor's risk owner. Certifications can have file attachments (e.g. certificate PDFs, audit reports).

## Attachments

Vendors support file attachments for contracts, agreements, scope documents, and certification evidence:

| Attribute | Description |
|-----------|-------------|
| **File Name** | Original uploaded filename |
| **Display Name** | User-friendly label shown in the UI |
| **Notes** | Optional description of the attachment |
| **MIME Type** | Detected content type |
| **Size** | File size in bytes |

### Attachment Security

- **Upload validation** — extension allowlist plus magic-byte checks reject renamed/mismatched files; dangerous client MIME types (HTML, SVG, JS, PHP, XML, executables, shell scripts) are rejected; stored MIME types are derived server-side from the validated extension; original filenames are reduced to a safe basename with control/bidi characters stripped and capped at 255 bytes
- **Drag-and-drop** — files can be added by dragging and dropping onto the attachment area, or by clicking to browse
- **Extension allowlist** — fixed to `pdf`, `png`, `jpg`, `jpeg`, `docx`, `xlsx` for vendor and certification attachments
- **Magic-byte validation** — file signatures checked to detect renamed files
- **Size limit** — 20 MB fixed for vendor, certification, and Trust Center document attachments (Trust Center badge/subprocessor images are capped at 2 MB); portal evidence uploads use the configurable `maxUploadMb` and allowed extensions in **Admin → Storage** (default 20 MB, maximum 100 MB)
- **Authenticated serving** — files served via `GET /api/attachments/[id]`, never directly from storage
- **Inline display** restricted to PDF, PNG, JPEG, GIF, WebP — all other types force download

## Vendor Import (CSV)

Bulk-import or bulk-update vendors via CSV using a step-by-step wizard.

1. Navigate to **Vendors → Import**.
2. **Upload** — Select a CSV file, or download the CSV template from the link provided on the page. The app parses the file and shows a preview of the first 10 rows.
3. **Review** — Confirm the import. The summary shows how many rows will be processed. Click **Import vendors** to execute.

**CSV columns:** `id` (optional — include to update an existing vendor), `externalid` (optional — your reference ID from another system), `name`, `contactemail` (both required), plus optional: `contactname`, `owneremail` (internal risk owner email address), `tier`, `website`, `notes`, `servicedescription`, `datasensitivity`, `contractrenewaldate` (`YYYY-MM-DD`), `contractvalue`, `geographicrisk`, `tags`. Max file size: 1 MB.

Rows with an `id` or `externalid` matching an existing vendor record will **update** that vendor instead of creating a new one. For updates, columns present in the CSV header overwrite the existing value (a blank cell clears that field); optional columns omitted from the header are preserved. `owneremail` resolves to an existing internal user, and an unknown address rejects that row. Rows without either match will create new vendor records. Invalid rows (including invalid email, date, risk level, or owner) are skipped and reported after import.

## Vendor Export (CSV)

### Vendor list export

Download vendor data as a CSV file from the Vendors page using the **Export CSV** dropdown:

- **All vendors** — exports every vendor in the database (unfiltered, regardless of current search/tier filters).
- **Current page** — exports only the vendors matching the current search, tier filter, sort, and page.

The CSV includes columns: `id`, `name`, `externalid`, `contactname`, `contactemail`, `owneremail`, `tier`, `website`, `notes`, `servicedescription`, `datasensitivity`, `contractrenewaldate`, `contractvalue`, `geographicrisk`, `tags`. The `id` or `externalid` column can be used to update vendors via import (see [Vendor Import](#vendor-import-csv)). Files are UTF-8 with a byte-order mark, so spreadsheets display accented characters and symbols correctly.

### Single-vendor export

Use **Export CSV** on a vendor page (or `GET /api/v1/vendors/{vendorId}/export`, requiring **Vendors: view**) to download a multi-section CSV for that vendor. Assessment- and finding-derived content requires **Assessments: view**; without it the file contains only the summary, certifications, and customer responsibility sections.

With **Assessments: view**, the export contains:

- **Summary** — vendor profile fields (name, external ID, contact name and email, tier, website, owner, service provided, data sensitivity, contract renewal, contract value, geographic risk, tags, notes), overall score, inherent risk level and score, residual RAG band, trend, last assessed date, next review date, open findings summary with critical/high counts, and customer responsibility compliance progress. Without **Assessments: view**, trend, next review, and open findings rows are omitted.
- **Assessments** — assessment title, status, score, submitted date, due date, recurrence, next run/review date, and template/version.
- **Certifications** — certification name, issuer, issued/expiry dates, expiry status, and notes.
- **Customer Responsibility** — control code, title, framework, status, assignee, notes, and completion date.
- **Framework Coverage** — framework, version, domain, control count, and domain compliance percentage from the latest assessment.
- **Findings** — assessment, finding title, severity, status, control codes, created/resolved dates, and resolution note.

Tier, data sensitivity, contract value, and geographic risk are written using readable labels (`None`, `Low`, `Medium`, `High`, etc.); dates use `YYYY-MM-DD`. The file is UTF-8 with a byte-order mark.

## Vendor Risk Profile PDF

Use **Download PDF** on a vendor page to generate a vendor risk profile. It includes vendor details, inherent risk, certifications with expiry status, overall score and last assessed date, and vendor-wide customer responsibility progress and actions; with **Assessments: view** it also includes next review, trend, assessment/finding counts, full assessment history, framework compliance using each framework's latest assessment, and findings with resolution notes/dates and resolver. See [PDF reports](./reports).

## Vendor Comparison

Compare two vendors side-by-side or compare assessments from the same vendor to see what changed:

- **Same-vendor over time** — compare two assessments for the same vendor. Open it from the vendor detail page (**Risk profile band → Compare last two**; requires **Assessments: view**) or choose the same vendor for both sides on the compare page.
- **Cross-vendor** — compare each vendor's latest scored assessment against the other on the vendor comparison page.
- **Answer diff** — side-by-side view showing previous and current responses, with compliance change arrows (improved/degraded) and a **changed** badge on rows where compliance changed; changed rows are highlighted.
- **Assessment context** — each side shows the compared assessment title and status.

Use the **Compare** button on the vendor list page, or the **Compare** action on a vendor detail page, to initiate a comparison (requires **Assessments: view**).
