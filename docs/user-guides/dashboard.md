# Dashboard

The dashboard is your operational view of vendor risk — what needs attention now, how the portfolio scored recently, and what is currently in flight. Portfolio-wide charts, attention lists, certificates, contracts, and the PDF report live on the separate [Portfolio overview](./portfolio-overview) screen.

## Top Metrics

Four stat cards at the top of the dashboard give you an at-a-glance summary:

| Card | What It Shows |
|---|---|
| **Vendors monitored** | Total vendor count, with the number added this calendar quarter |
| **Open findings** | Unresolved findings across all vendors, with the number closed this calendar month |
| **Assessments in flight** | Assessments in `SENT`, `IN_PROGRESS`, `SUBMITTED`, or `UNDER_REVIEW`, with the number awaiting the vendor (`SENT`) |
| **Average score** | Mean of each vendor's latest scored assessment (status Submitted, Under review, or Completed with a score), with the point change versus the same latest-per-vendor average at the end of the previous calendar quarter (or "No prior quarter" when unavailable). The same definition is used on the Portfolio overview. |

## Risk Posture

The **Risk posture** chart covers the trailing 12 months and has two views:

- **Score** — a monthly area chart of the average vendor score from scored assessments. Each vendor contributes its latest scored assessment as of that month's end. A dashed target line shows the configured green RAG threshold from Admin → Scoring.
- **Findings** — grouped monthly bars comparing new findings (`createdAt`) with resolved findings (`resolvedAt`). Both remediated and risk-accepted findings count as resolved.

## Recent Assessments

The **Recent assessments** table shows up to ten non-draft assessments ordered by their latest activity; on smaller screens only the first five rows are displayed. Columns show the vendor, template, status, progress, and score. **View all** opens the assessments list.

## Right Rail

- **Open findings** — the shared severity breakdown card with critical, high, medium, and low counts; each row links to the filtered risk register and the card links to all open findings.
- **Upcoming reviews** — assessment due dates and any stored next-review/reassessment dates due in the next 30 days, with relative day labels.
- **Coverage** — freshness buckets (assessed in the last 12 months, stale older than 12 months, never assessed) with progress bars, followed by a separate secondary framework-mapping count. The note explains that freshness buckets sum to total vendors while framework mapping overlaps them (it measures whether the latest scored assessment has at least one framework-linked question).

## Assessments Created

A full-width interactive area chart at the bottom of the dashboard shows the count of non-draft assessments created per day in UTC. Use the time range selector (7, 30, or 90 days); the chart has a visible Y-axis, localized tooltips, and shows an explicit empty state when no assessments were created in the selected range.

## Access and visibility

The dashboard is available to any role with **Vendors: view**. Assessment- and finding-related cards, charts, and the activity timeline are hidden unless the role also has **Assessments: view**. The **New vendor** action requires **Vendors: create**, and the **Assessments** shortcut requires **Assessments: view**. The header **Create** menu lists New vendor (Vendors: create), New assessment (Assessments: create + Vendors: view), New self-assessment (Assessments: create + edit), and New template (Templates: create); it is hidden when none apply.

## Portfolio overview and PDF report

Use **Portfolio overview** in the sidebar (`/reports/portfolio`) for portfolio-level charts, the full Needs attention view, highest-risk vendors, top deficient controls, and certificates and contracts. Use **Download PDF** there to generate a PDF portfolio report containing overview stats, score distribution and thresholds, open findings by severity, coverage, risk by tier, assessment status, needs-attention details with reassessments, the full vendor table sorted lowest score first, top deficient controls with framework mapping, certificates and contracts, and methodology notes for board presentations, periodic review meetings, or external audit evidence. Assessment, finding, coverage, risk-by-tier, needs-attention, top-control, and reassessment sections require **Assessments: view**; without it the PDF contains only the vendor register, certificates and contracts, and methodology notes.

For the full report catalogue and permission-scoped PDF details, see [PDF reports](./reports). The Portfolio overview also provides an **Obligations PDF** for certificates, contracts, and reassessments.

## Keyboard Shortcuts

Press **`?`** (question mark) or **`Ctrl+K`** (Windows/Linux) / **`Cmd+K`** (Mac) to open the command palette — a searchable list of every page you have permission to access.

| Key | Action |
|---|---|
| `?` or `Ctrl/Cmd+K` | Open / close the command palette |
| `Ctrl/Cmd+B` | Toggle the sidebar |
| `↑` / `↓` | Navigate through results |
| `Enter` | Open the selected page |
| `Esc` | Close the palette |

Type to fuzzy-search by page name. `?` and `Ctrl/Cmd+B` are ignored while typing in fields or editors, during IME composition, and while a dialog or sheet is open. `Ctrl/Cmd+K` is ignored when another dialog is open and from rich-text editors (it still opens from ordinary input fields). The palette only shows pages your role has permission to access — a Viewer will not see settings or admin pages.

## Idle Timeout

If your session is inactive for longer than the configured session timeout (default: 30 minutes), a 60-second countdown appears. If you do not interact with the page before the countdown reaches zero, you are automatically signed out.

The timeout is configurable under Admin → Sign-in. Setting it to `0` disables the timer entirely.

The countdown resets on any mouse movement, keyboard input, scroll, or tap — you only need to interact with the page, not click anything specific.
