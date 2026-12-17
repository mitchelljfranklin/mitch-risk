# Assessments

Assessments are questionnaires sent to vendors. They freeze a template's questions at creation time and track the vendor's responses through a lifecycle from draft to completion.

## Lifecycle

```
    ┌──────────┐
    │  DRAFT   │
    └────┬─────┘
         │ Send (token generated, email sent)
    ┌────▼──────┐
    │   SENT    │──────────────────────────────┐
    └────┬──────┘                              │
         │ Vendor opens portal link            │ Overdue if past
    ┌────▼──────────┐                          │ due date
    │  IN_PROGRESS  │◄─────────────┐           │
    └────┬──────────┘              │           │
         │ Vendor submits          │           │
    ┌────▼──────┐    Reviewer      │           │
    │ SUBMITTED │    requests      │           │
    └────┬──────┘    clarification │           │
         │─────────────────────────┘     ┌─────▼─────┐
    ┌────▼──────┐                        │  OVERDUE  │
    │UNDER_REVIEW│                       └───────────┘
    └────┬──────┘
         │ Reviewer finalizes
    ┌────▼──────┐
    │ COMPLETED │
    └───────────┘
```

## Status Meanings

| Status | Meaning |
|--------|---------|
| `DRAFT` | Assessment created but not yet sent to vendor |
| `SENT` | Token generated, email dispatched, vendor has not opened the link |
| `IN_PROGRESS` | Vendor has opened the portal and started answering |
| `SUBMITTED` | Vendor has submitted all answers; portal is now read-only |
| `UNDER_REVIEW` | Reviewer has opened the assessment for review |
| `COMPLETED` | Review finalized, score calculated, findings generated |
| `OVERDUE` | Past the due date while still in SENT or IN_PROGRESS (computed dynamically, not a stored status) |

## Sending an Assessment

1. Create an assessment from a published template and select a vendor.
2. Set a due date. Optionally set a portal password or recurrence schedule.
3. Click **Send**. The platform:
   - Generates a 256-bit opaque token for the portal URL
   - SHA-256 hashes the token for database lookup
   - Sends the invite email (with password if set)
   - Logs the send in the audit trail and notification log
4. The vendor receives an email with the portal link: `https://app.example.com/portal/<token>`
5. Tokens can be revoked or regenerated at any time from the assessment detail page.

## Bulk Send

Send the same questionnaire to multiple vendors at once from **Vendors → Bulk Send**. The process uses a 3-step wizard:

1. **Configure** — Select a template, set a due date, optionally assign a reviewer and portal password.
2. **Vendors** — Search, filter, and select which vendors to send to. Use the "Select all" checkbox or pick individual vendors.
3. **Send** — Review the summary and confirm. Each vendor receives their own assessment titled "Template Name — Vendor Name" with a unique portal token and invite email.

The result shows counts of assessments sent, skipped (vendors with no contact email), and email delivery failures.

## Assessment List

The assessments list shows all assessments in a table with columns for assessment, vendor, status, progress, score, and due date. Use the filter bar to search by title or vendor, filter by status or a date range, switch scope between **All**, **Mine**, and **Overdue**, and choose the rows per page. **Click a sortable column header** to sort the table — click again to reverse the order. The sort dropdown provides the same options (creation date, score, status, due date, vendor name). Filters, sort, scope, and pagination update the list in place and are reflected in the URL for shareable links.

## Portal Access

The vendor portal is a no-login experience:
- **Token in URL** provides access — 43-character base64url string
- **Optional password gate** — bcrypt-hashed, rate-limited (5 attempts/min default)
- **Rich help text** — questions display formatted Markdown guidance (bold, italic, lists, links) to help vendors understand requirements
- **Auto-save** — progress is persisted as the vendor answers, with a visible save indicator and retry banner if saving fails
- **Conditional logic** — only relevant questions are shown; `equals`/`notEquals` comparisons are case-insensitive
- **Section stepping** — multi-section questionnaires show one section per page with Back/Continue navigation and a review page before submission
- **Read-only after submission** — vendors can view formatted answers, submitted evidence files (images inline, other files linked), and vendor-visible comments. Submitted evidence files are served through a token-scoped portal route, so vendors can open them without a staff login.
- **Vendor-visible comments while editable** — clarification notes and vendor-visible comment threads appear in the editable portal, and vendors can reply to existing threads or clarification requests
- **Send-back-to-vendor** — reviewer can reopen the portal for clarification

## Recurring Assessments

Assessments can be set to recur automatically:

| Schedule | Behavior |
|----------|----------|
| **None** | One-time assessment (default) |
| **Quarterly** | New assessment created automatically every 3 months |
| **Annual** | New assessment created automatically every 12 months |

The cron job (`/api/cron/run`) creates the next assessment when the current one is completed or when the next scheduled date arrives. Each recurrence inherits the same template and vendor.

## Scoring Engine

### How Scoring Works

The scoring engine evaluates each response against its question's expected answer:

1. **Exclude unscorable questions** — `FREE_TEXT`, `FILE_UPLOAD`, `DATE`, `URL`, `EMAIL` types are excluded (returned as `null` compliance).
2. **Exclude N/A responses** — questions marked "Not Applicable" by the vendor are excluded from the score.
3. **Compare each scorable response** against its expected answer.
4. **Apply risk weight** — compliant response earns the full weight; non-compliant earns 0.
5. **Calculate total** — `totalScore = sum(weightedScores) / sum(maxScores)`, yielding a 0–1 ratio.

### RAG Classification

Scores are classified into Red/Amber/Green bands:

| Classification | Score Range | Color |
|----------------|:-----------:|:-----:|
| **Green** | ≥ 85% | Compliant — low risk |
| **Amber** | 60% – 84% | Partially compliant — medium risk |
| **Red** | < 60% | Non-compliant — high risk |
| **Unscored** | No scorable questions | No data — no auto-score possible |

RAG thresholds and risk weight values are configurable in Admin → Scoring.

### Findings Reconciliation

After scoring, the engine reconciles findings:
- **Auto-findings** are upserted for each non-compliant auto-scored response (keyed by `responseId`)
- **Manual findings** (created by reviewers) are untouched — they have no `responseId`
- **Reviewer decisions** (`status`, `resolutionNote`, `resolvedById`) are preserved on upsert
- **Complaint findings** from previous runs are cleaned up when the response becomes compliant
- **Vendor overall score** is updated after reconciliation

## Assessment Detail View

The assessment detail page is a lifecycle workspace:

- **Lifecycle stepper** — Draft, Awaiting vendor, In progress, Submitted, Under review, and Completed, with completed and current steps highlighted.
- **Status guidance** — a callout explains the current phase. Drafts explain sending vs generating a link; submitted/under-review assessments show how many responses still need a decision before finalizing; completed assessments explain reopening review.
- **Metadata** — due date, sent timestamp, submitted timestamp, and recurrence with next review date.
- **Draft layout** — Draft details/settings editor alongside a **Vendor access** card for sending to the vendor, generating a link only, custom recipients, and an optional portal password.
- **Responses workspace** — in-place review filter switch (All, Pending, Approved, Clarification, Unanswered) with live counts, search, **Next pending**, and collapsible sections with reviewed/total counts. Each response card shows the question type, section, question, status, a summary line with the answer, expected answer, risk weight, and section score, evidence with preview/attach actions, reviewer attribution, and a collapsible review panel. The expanded panel lays out **Review decision** and a read-only **Answer** side by side, then a full-width **Note for the vendor** field with visibility guidance, a **Visible to vendor** or **Internal** badge that follows the selected decision, **Cancel** / **Save decision** actions, and threaded comments.
- **Score card** — RAG score badge and progress bar using the configured thresholds from Admin → Scoring, per-section weighted progress bars, and a calculation definition callout.
- **Review progress card** — stacked bar and legend for approved, clarification requested, pending saved responses, and unanswered questions, with all answerable questions (including unanswered) in the totals.
- **Findings card** — linked findings with severity/status badges, control codes, resolution notes, and the slide-over status editor; a link opens the filtered risk register.
- **Vendor access card** — active link state, password-protected badge, expiry, copy/open portal actions, extend 30 days, regenerate with confirmation, and revoke. Non-edit roles do not see a false revoked message; regeneration is confirmed because it invalidates the previous link immediately.
- **Export guidance** — Download PDF is the formatted assessment report; Audit evidence pack bundles answers, review decisions, findings, evidence index, and comments for audit export.

## Assessment Reports and Evidence Pack

Submitted, under-review, and completed assessments expose two PDF actions: **Download PDF** (the assessment report) and **Audit evidence pack** (responses, review decisions, findings, evidence metadata, comments, and methodology notes). The assessments list also provides **Operations PDF** for the portfolio-wide assessment operations report. See [PDF reports](./reports).

## Comparing Assessments

Compare two assessments to see what changed between submissions:

- **Same-vendor over time** — pick two assessments for the same vendor from the compare page selector to see score trend and which answers changed. If the vendor has fewer than two assessments, an empty state links back to the vendor instead of a dead end.
- **Cross-vendor picker** — choose Vendor A and Vendor B on the compare page. The pickers remain available above results and error states, and selecting the same vendor redirects to that vendor's assessment comparison. Scored assessments include submitted, under-review, and completed statuses.
- **Compliance change badges** — arrows show whether each answer's compliance improved (↑), degraded (↓), or stayed the same
- **Answer diff** — side-by-side comparison showing previous and current answers for each question
- Navigate from the vendor detail page via **Compare last two** or from the assessment list
