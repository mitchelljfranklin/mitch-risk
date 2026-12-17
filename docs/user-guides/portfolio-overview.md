# Portfolio overview

The **Portfolio overview** screen (`/reports/portfolio`) is the analytical and reporting companion to the dashboard. It collects the portfolio-wide views that answer how the vendor portfolio is doing and what systemic gaps need attention.

Access requires **Vendors: view**, the same as the dashboard. Sections that depend on assessments and findings are hidden unless the role also has **Assessments: view**. The **Download PDF** action and `/api/dashboard/report` require **Vendors: view** and follow the caller's permissions: without **Assessments: view** the PDF contains only the vendor register, certificates and contracts, and methodology notes; with **Assessments: view** it also includes the assessment, finding, coverage, risk-by-tier, needs-attention, top-control, and reassessment sections.

## Summary strip

Four compact cards at the top of the page mirror the PDF report snapshot: vendor count, average score, open findings (with the critical count), and needs attention (with the overdue count).

## Needs attention and certificates

The first row pairs **Needs attention** with **Certificates & contracts** on wide screens:

- Compact triage rows for unreviewed submissions, overdue assessments, vendors below the amber score threshold, reassessments due or overdue (including those in the next 60 days), clarifications awaiting vendors, and — for users who can manage settings — failed emails in the last 24 hours.
- Rows with an existing filtered destination navigate directly (for example unreviewed submissions to the filtered assessments list).
- Rows driven by vendor or assessment lists open a slide-over Sheet instead of expanding the card inline, keeping the page layout stable. Each Sheet has a footer link to the relevant filtered list or ordering.
- The card header summarises the number of items across the active areas.
- **Certificates & contracts** shows the first three expired or upcoming vendor certifications and contract renewal dates within the next 60 days. When there are more than three, **View all** opens the full list in a slide-over Sheet. Overdue items are flagged with a destructive badge and day count; upcoming items show their renewal date and relative days.

## Portfolio analytics

Breakdown cards use the same label/count progress-bar styling as the dashboard **Open findings** card. Each clickable row drills into the relevant filtered list:

- **Portfolio health** — stacked RAG distribution bar with labelled rows showing vendor count and percentage for green, amber, red, and unscored. The threshold subtitle reflects the configured values from Admin → Scoring.
- **Risk by tier** — stacked RAG bar for each vendor tier with its total count; filterable tiers link to the vendors list by tier.
- **Coverage** — assessed in the last 12 months, not assessed in the last 12 months, never assessed, and mapped to a framework, with counts out of total vendors.
- **Open findings by severity** — open findings grouped into critical, high, medium, and low; each row links to the filtered risk register.
- **Assessment status** — assessment counts by lifecycle status. Each row links to the filtered assessments list; overdue assessments appear as a separate callout linking to the overdue scope rather than as an additional status bar.

## Highest-risk vendors and top deficient controls

- **Highest-risk vendors** — the six lowest-scoring vendors, with unassessed vendors listed last. Each row shows the latest assessment, score badge, and either an overdue badge (when the vendor has overdue assessments) or the vendor tier badge.
- **Top deficient controls** — the controls most frequently marked non-compliant across vendor assessments, with a link to the risk register. An explicit empty state appears when there are no mapped non-compliant controls.

## Download PDF

**Obligations PDF** downloads the certificates, contracts, and reassessments schedule through `/api/reports/obligations` (see [PDF reports](./reports)).

**Download PDF** generates the portfolio PDF report through the existing `/api/dashboard/report` endpoint. For callers with **Assessments: view**, it includes overview stats (vendor count, average score, open findings with critical count, and needs attention with overdue count), score distribution with configured RAG thresholds, open findings by severity, coverage, risk by tier, assessment status counts, needs-attention detail (submitted awaiting review, overdue assessments, vendors below the amber score threshold, and reassessments due or overdue), the full vendor table sorted lowest score first with last assessed date, open findings and overdue counts, top deficient controls with framework and domain, certificates and contracts due or overdue in the next 60 days, and methodology notes for board presentations, periodic review meetings, or external audit evidence. Without **Assessments: view**, the PDF is limited to the vendor register, certificates and contracts, and methodology notes.
