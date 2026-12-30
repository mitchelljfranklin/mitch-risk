# Assessments

Assessments are questionnaires sent to vendors. They freeze a template's questions at creation time and track the vendor's responses through a lifecycle from draft to completion.

## Lifecycle

```
┌─────────┐  Send   ┌─────────┐  first saved answer  ┌─────────────┐  submit  ┌────────────┐
│  DRAFT  │────────▶│  SENT   │─────────────────────▶│ IN_PROGRESS │─────────▶│ SUBMITTED  │
└─────────┘         └─────────┘                      └─────────────┘          └─────┬──────┘
                                                                                   │ first saved review decision
                                                                                   ▼
                                                                             ┌──────────────┐
                                                                             │ UNDER_REVIEW │
                                                                             └──────┬───────┘
                                                                                    │ finalize
                                                                                    ▼
                                                                              ┌───────────┐
                                                                              │ COMPLETED │
                                                                              └───────────┘
```

Reviewers can send a `SUBMITTED` or `UNDER_REVIEW` assessment back to the vendor (returning it to
`IN_PROGRESS`, resetting the link to 30 days), and can reopen a `COMPLETED` assessment back to
`UNDER_REVIEW`. Overdue is a computed attention state rather than a stored status.

## Status Meanings

| Status | Meaning |
|--------|---------|
| `DRAFT` | Assessment created but not yet sent to vendor |
| `SENT` | Token generated, email dispatched, vendor has not saved an answer yet |
| `IN_PROGRESS` | Vendor has saved at least one answer in the portal |
| `SUBMITTED` | Vendor has submitted all answers; portal is now read-only; scoring and findings reconcile on submission |
| `UNDER_REVIEW` | The first saved review decision moves a submitted assessment into review |
| `COMPLETED` | Review finalized |
| `OVERDUE` | Past the due date while still in SENT or IN_PROGRESS (computed dynamically, not a stored status) |

## Sending an Assessment

Assessments start as a **Draft**: create one from a published template and select a vendor plus a
due date. The draft workspace has a details editor beside the **Vendor access** card, where you can
optionally set a portal password, then click **Send to vendor** (or **Generate link only** to create the
token without sending an email).

Sending the assessment:
- Generates a 256-bit opaque token for the portal URL
- Stores a SHA-256 lookup hash plus an AES-256-GCM-encrypted copy for staff re-display
- Sends the invite email (including the password if one is set)
- Logs the send in the audit trail and notification log

The vendor receives an email with the portal link: `https://app.example.com/portal/<token>`.
Tokens can be revoked, extended by 30 days, or regenerated at any time from the assessment detail
page. Revoking or regenerating invalidates the previous link immediately.

When upgrading from a release that did not enforce portal token expiry, active legacy links that were already past their original 30-day expiry receive a one-time 30-day grace window so in-flight questionnaires are not cut off immediately. Expired links outside that upgrade repair still require a staff extension or regeneration.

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
- **Conditional logic** — only relevant questions are shown; `equals`/`notEquals`/`contains`/`notContains` comparisons are case-insensitive and trimmed; on multi-select answers `contains` matches an option and `equals` matches a single selected option
- **Section stepping** — multi-section questionnaires show one section per page with Back/Continue navigation and a review page before submission
- **Read-only after submission** — vendors can view formatted answers, submitted evidence files (images inline, other files linked), and vendor-visible comments. Submitted evidence files are served through a token-scoped portal route, so vendors can open them without a staff login.
- **Vendor-visible comments while editable** — clarification notes and vendor-visible comments appear in the editable portal; vendors can post a new comment on a question that has a clarification request or existing vendor-visible comments (vendor comments are added per question rather than nested replies)
- **Send-back-to-vendor** — reviewer can reopen the portal for clarification

> Recurring assessment schedules are not configurable from the UI or REST API in this release. Existing stored recurrence schedules with a next-review date still run automatically: the scheduler clones the assessment, sends a new invitation, and advances the next-review date. Create a new assessment manually when no stored schedule exists.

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
- **Responses that become compliant** — auto-findings still `OPEN` are removed; `REMEDIATED` and `RISK_ACCEPTED` findings are preserved as history. A resolved finding is not re-raised while the response stays non-compliant; a new `OPEN` finding is created only if a compliant (or hidden/not-applicable) response later becomes non-compliant again
- **Vendor overall score** is updated after reconciliation

## Assessment Detail View

The assessment detail page is a lifecycle workspace:

- **Lifecycle stepper** — Draft, Awaiting vendor, In progress, Submitted, Under review, and Completed, with completed and current steps highlighted.
- **Status guidance** — a callout explains the current phase. Drafts explain sending vs generating a link; submitted/under-review assessments show how many responses still need a decision before finalizing; completed assessments explain reopening review.
- **Metadata** — due date, sent timestamp, submitted timestamp, and the stored recurrence label/next review date when present.
- **Draft layout** — Draft details/settings editor alongside a **Vendor access** card for sending to the vendor, generating a link only, custom recipients, and an optional portal password.
- **Responses workspace** — in-place review filter switch (All, Pending, Approved, Clarification, Unanswered) with live counts, search, **Next pending**, and collapsible sections with reviewed/total counts. Each response card shows the question type, section, question, status, a summary line with the answer, expected answer, risk weight, and section score, evidence with preview/attach actions, reviewer attribution, and a collapsible review panel. The expanded panel lays out **Review decision** and a read-only **Answer** side by side, then a full-width **Note for the vendor** field with visibility guidance, a **Visible to vendor** or **Internal** badge that follows the selected decision, **Cancel** / **Save decision** actions, and threaded comments.
- **Score card** — RAG score badge and progress bar using the configured thresholds from Admin → Scoring, per-section weighted progress bars, and a calculation definition callout.
- **Review progress card** — stacked bar and legend for approved, clarification, pending saved responses, and unanswered questions (the decision badge reads "Clarification requested"), with all answerable questions (including unanswered) in the totals.
- **Findings card** — linked findings with severity/status badges, control codes, resolution notes, and the slide-over status editor; a link opens the filtered risk register.
- **Vendor access card** — active link state, password-protected badge, expiry, copy/open portal actions, extend 30 days, regenerate with confirmation, and revoke. Non-edit roles do not see a false revoked message; regeneration is confirmed because it invalidates the previous link immediately.
- **Export guidance** — Download PDF is the formatted assessment report; Audit evidence pack bundles answers, review decisions, findings, evidence index, and comments for audit export.

## Assessment Reports and Evidence Pack

Submitted, under-review, and completed assessments expose two PDF actions: **Download PDF** (the assessment report) and **Audit evidence pack** (responses, review decisions, findings, evidence metadata, comments, and methodology notes). The assessments list also provides **Operations PDF** for the portfolio-wide assessment operations report. See [PDF reports](./reports).

## Comparing Assessments

Compare two assessments to see what changed between submissions:

- **Same-vendor over time** — pick two assessments for the same vendor from the vendor compare page selector (the picker lists all of that vendor's assessments). If the vendor has fewer than two assessments, an empty state links back to the vendor instead of a dead end.
- **Cross-vendor picker** — choose Vendor A and Vendor B on the compare page. The pickers remain available above results and error states, and selecting the same vendor redirects to that vendor's assessment comparison. Scored assessments include submitted, under-review, and completed statuses; each vendor's latest scored assessment is compared side by side.
- **Compliance change markers** — an arrow shows whether each answer's compliance improved (↑) or degraded (↓), and a **changed** badge follows a compliance change; changed rows are highlighted.
- **Answer diff** — side-by-side comparison showing previous and current answers for each question.
- Open the same-vendor comparison from the vendor detail page via **Compare last two** in the Risk profile band.
