# Review & Findings

After a vendor submits their assessment, the review process begins. Reviewers examine responses, make decisions, collaborate through comments, and manage the findings that result from non-compliant answers.

## Review Workflow

### Lifecycle workspace

The assessment detail page shows the full lifecycle (Draft → Awaiting vendor → In progress → Submitted → Under review → Completed), a status guidance callout, and metadata. Under-review and completed assessments use a sidebar layout with the in-place responses workspace on the left and score, review progress, findings, and vendor access cards on the right.

### Per-Question Review

Each answerable question can be reviewed individually:

1. Open a submitted assessment; the first decision moves it from **Submitted** to **Under review**.
2. Use the in-place response filters — **All**, **Pending**, **Approved**, **Clarification**, **Unanswered** — or search responses. **Next pending** jumps to the next response still needing a decision. Sections can be collapsed and show reviewed/total counts. Each response card shows badges for question type and section, the status, answer, expected answer, risk weight, section score, evidence, and reviewer attribution; expand it to edit the decision and comments.
3. For each question, the reviewer can:
   - **Approve** — accept the answer as compliant
   - **Request Clarification** — request clarification with a vendor-visible note
   The expanded review panel shows **Review decision** beside a read-only **Answer**, followed by **Note for the vendor** and guidance explaining that clarification notes are vendor-visible, approved-answer notes stay internal, and changing a decision archives the previous vendor-visible note as a comment. The visibility badge follows the selected decision, and **Cancel** collapses the panel without saving.
4. Review progress totals include unanswered questions and show a stacked split of approved, clarification, pending, and unanswered responses. Unanswered questions do not block finalizing because they have no saved vendor response; pending and clarification requested answers still need a decision.
5. After all saved non-N/A answers are approved, **Finalize** completes the assessment. The guidance callout shows how many saved responses still need a decision while finalizing is blocked.

### Send Back to Vendor

When a reviewer sends an assessment back:
- The assessment transitions to `IN_PROGRESS`
- The portal reopens for the vendor and the link expires in 30 days
- The vendor can edit their responses and resubmit
- The reviewer's message is included in the email, and clarification notes are visible to the vendor
- If a clarification email fails to send, only failed recipients are retried. The send-back action remains available on the assessment after a reload and can also be retried from **Admin → Email tracking**
- This loop can repeat as needed until the reviewer approves

### Finalizing

When the reviewer finalizes the assessment:
- Status changes to `COMPLETED`
- The score and findings already computed at vendor submission/resubmission remain as calculated
- The audit trail records the finalization

## Comments

Comments support collaboration between reviewers and vendors:

| Visibility | Visible To | Use Case |
|------------|------------|----------|
| **Internal** | Staff only | Reviewer notes, team discussion, risk decisions |
| **Vendor** | Staff + Vendor | Clarification requests and vendor-visible discussion |

- **Internal comments are threaded** — staff can reply to existing comments within a per-question thread.
- **Comments are per-question** — each question has its own comment thread.
- **Vendor portal comments** — while the assessment is editable, vendors can post a new comment on a question that has a clarification request or existing vendor-visible comments. Vendor comments are added to that question (not nested as threaded replies).
- Internal comments are **never** rendered in the vendor portal.
- After submission, vendors can still view vendor-visible comments in the submitted portal. Internal comments are never rendered in either portal view.

## Findings

### Findings Lifecycle

```
    ┌──────────┐
    │   OPEN   │
    └────┬─────┘
         │
    ┌────┴─────────┐
    ▼              ▼
┌──────────┐  ┌──────────────┐
│REMEDIATED│  │RISK_ACCEPTED │
└──────────┘  └──────────────┘
```

| Status | Meaning |
|--------|---------|
| `OPEN` | Finding is unresolved — requires action |
| `REMEDIATED` | Vendor has addressed the issue |
| `RISK_ACCEPTED` | Reviewer has accepted the risk without remediation |

### Auto-Generated Findings

When the scoring engine runs at vendor submission (and again on resubmission after a send-back):
- Each **non-compliant** auto-scored response generates a finding
- The finding includes the response, question text, control codes, and severity
- **Severity** is derived from the question's risk weight (`CRITICAL`, `HIGH`, `MEDIUM`, `LOW`)
- Auto-findings are **upserted** — if a finding already exists for that response, it is updated rather than duplicated

### Manual Findings

Reviewers can create manual findings for:
- Unscorable responses (free text, file uploads) that need follow-up
- Issues not tied to a specific question
- Observations during review not captured by auto-scoring

Manual findings have no `responseId` and are never affected by scoring reconciliation.

### Findings Reconciliation Behavior

When the scoring engine re-runs (on vendor resubmission after a send-back):
- **Upsert, don't overwrite** — existing reviewer decisions are preserved
- **Reviewer-set status** and **resolution note** are retained
- **Compliant now** — findings for responses that became compliant are deleted **only if** their status is `OPEN`; `REMEDIATED` and `RISK_ACCEPTED` findings are preserved
- **Resolved while still non-compliant** — no new `OPEN` finding is raised by a rescore or resubmission while the response stays non-compliant
- **New non-compliance** — findings are created when a compliant, hidden, or not-applicable response becomes non-compliant

## Risk Register

The Risk Register provides a cross-vendor view of findings and customer responsibilities:

- **Segmented views** — Findings and Customer responsibilities each have their own heading badge, subtitle, statistics cards with explanatory notes, filters, callouts, and empty state; Findings KPI cards link to their matching filters, and only the Findings view shows the risk register PDF action.
- **Filter and sort** by status, severity, vendor, and sort order, with Clear and Previous / range / Next pagination in the filter bar, plus a **Filters & sorting help** card explaining priority, severity, open, and risk-accepted definitions.
- **Finding cards** link to the vendor and assessment, show inline control-code pills, opened date and open age (or resolved date and resolver), severity/status badges, description, a suggested next step for open critical findings, and remediation/risk-acceptance notes; open finding cards also show the assessment answer weight and expected answer.
- **Bulk updates** use a dark selection bar showing the selected count on the page, a status selector, update confirmation, and clear selection; select-all-on-page supports indeterminate state.
- **Slide-over status editor** — open a finding's **Update status** sheet to see its severity and set status, with a dynamic **Remediation note** / **Risk acceptance rationale** label, evidence guidance, and **Cancel** / **Save status** actions.
- **Customer responsibilities view** — summary cards with explanatory notes, shared-responsibility callout, evidence file counts, and last-updated timestamps on each action card.
- **PDF export** — download findings from the page header in the Findings view

The Risk Register aggregates findings from all vendors, making it the central place to track outstanding risks across your vendor portfolio.
