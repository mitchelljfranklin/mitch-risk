# Customer Responsibility Tracking

When a vendor is SOC 2 or ISO 27001 certified, the certification's shared responsibility model means some controls are *their* job and some are *yours*. Mitch‑Risk tracks both sides so you know not just the vendor's compliance, but your own obligations too.

## How it works

1. **An admin marks controls as "shared responsibility"** in the **Frameworks** area (select a framework). SOC 2 ships with 13 controls pre-marked based on the published shared responsibility matrix. You can mark controls in any framework — ISO 27001, NIST CSF, Essential Eight, or a custom CSV import.

2. **When you record a vendor's certification**, check the "Compliance actions required" checkbox and select the relevant framework. Mitch‑Risk automatically creates a checklist of every shared-responsibility control from that framework, linked to the certification.

3. **The checklist appears in the vendor's Responsibilities tab**, grouped by certification, with a summary sidebar showing status counts and progress. The tab trigger also shows a completed/total progress badge when actions exist.

4. **For each item** you can track status (Pending, In Progress, Completed, Not Applicable), assign it to a team member, add notes, and attach evidence files (screenshots, policy documents, audit records).

5. **Both paths create certifications:** the Certifications card in the vendor Overview tab, and the Attach Evidence button on assessment reviews.

## Where to find it

- **Vendor detail → Compliance tab** — Cards show **Vendor compliance** and **Your compliance** (score cards) plus the **latest assessment** summary (all except **Your compliance** require **Assessments: view**), followed by a **How these numbers differ** note, domain compliance bars with framework and domain control counts and the configured RAG threshold legend, framework compliance cards (latest scored assessment per mapped framework with assessed control and gap counts), and a **Your responsibilities** card with progress and a **Manage responsibilities** link
- **Risk register** — Use the segmented **Findings** / **Customer responsibilities** view switch to see actions across every vendor instead of findings. The header badge, subtitle, note-bearing statistics cards, callout, filters, and empty state change with the selected view; responsibility cards include evidence counts and last-updated dates, and the findings PDF action is shown only in the Findings view
- **Vendor detail → Responsibilities tab** — The customer-responsibility manager plus a summary sidebar (status counts, progress bar, and how-it-works note), or a clear empty state when the vendor has no responsibility actions
- **Frameworks → Controls** — An admin with Frameworks: edit permission sees an accessible **Shared** checkbox on every control row, the control detail page, and an explanation of what shared-responsibility controls do

## Statuses

| Status | Meaning |
|---|---|
| **Pending** | You haven't started on this control yet |
| **In Progress** | Work is underway |
| **Completed** | The control is implemented (timestamp recorded automatically) |
| **Not Applicable** | This control doesn't apply to your organisation |

## Marking controls as shared responsibility

Only users with the **Frameworks: edit** permission can mark controls:

1. Go to **Frameworks** → select a framework. A **Shared-responsibility controls** note explains that marking a control creates customer responsibility actions when a vendor certification matches the framework. The vendor framework results page also shows how many controls in that framework are marked as shared responsibility.
2. In the controls list, check the "Shared" checkbox next to any control
3. The change saves immediately and is audit logged

Toggling shared responsibility also reconciles existing certifications for that framework: marking a control shared adds the corresponding responsibility action, while unsharing it removes the action and deletes its attached evidence.

You can also mark controls when importing a framework via CSV — include an optional `is_shared_responsibility` column with `true` or `false` values.

## Scoring

When shared-responsibility controls exist for a vendor, the Compliance tab shows:

- **Vendor compliance** — the vendor's score from their assessment responses
- **Your compliance** — the percentage of shared-responsibility controls you've marked as Completed or Not Applicable

Both are shown as score cards with RAG colouring driven by the configured thresholds in **Admin → Scoring** (defaults: red < 60%, amber 60–84%, green ≥ 85%). The vendor compliance card, framework compliance cards, and domain compliance bars require **Assessments: view**; **Your compliance** and the Responsibilities tab remain available with **Vendors: view**. The Responsibilities tab progress bars use semantic status tones (success when complete, accent while in progress), not RAG thresholds.

## Deleting a certification

When you delete a certification, its linked responsibility actions and their attached evidence are permanently deleted. Responsibility actions that are not linked to a certification are kept and can be reused if you add a matching certification later.

## Deleting a framework

When you delete a framework, its responsibility actions are reconciled against any remaining framework version with that name. If another version still marks controls as shared responsibility, matching actions are kept and updated to that version's control titles while actions for controls no longer shared are deleted. If no version with shared controls remains, all responsibility actions for that framework name and their attached evidence are permanently deleted.
