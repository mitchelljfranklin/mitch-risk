# Scoring Methodology

Mitch‑Risk uses a three‑layer risk model: **inherent risk** (before any assessment), **assessment scoring** (the vendor's answers to your questionnaire), and **residual risk** (what remains after you account for compensating controls). Together they tell a complete story about each vendor in your portfolio.

## Inherent Risk

Inherent risk is a pre-assessment estimate of the risk a vendor introduces purely by virtue of *who they are* and *what data they touch*. It is computed from static vendor attributes — the vendor's tier and the sensitivity of the data they handle — before any questionnaire is answered.

### Inherent Risk Factors

| Factor | Values | Notes |
|---|---|---|
| **Vendor tier** | `CRITICAL`, `HIGH`, `MEDIUM`, `LOW` | How important or integrated this vendor is to your business |
| **Data sensitivity** | `RESTRICTED`, `CONFIDENTIAL`, `INTERNAL`, `PUBLIC` | The highest classification of data the vendor handles |

Contract value and geographic risk are stored on the vendor profile for context and reporting, but are not currently part of the inherent risk calculation.

### Inherent Risk Formula

Each factor maps to a 0–1 scale:

| Tier | Weight | Data Sensitivity | Weight |
|---|---|---|---|
| `CRITICAL` | 1.0 | `RESTRICTED` | 1.0 |
| `HIGH` | 0.75 | `CONFIDENTIAL` | 0.75 |
| `MEDIUM` | 0.5 | `INTERNAL` | 0.5 |
| `LOW` | 0.25 | `PUBLIC` | 0.25 |

```
inherentRisk = (tierWeight + sensitivityWeight) / 2
```

Missing tier or data sensitivity defaults to a neutral weight of 0.5. The resulting value is a 0–1 score.

### Interpreting Inherent Risk

| Score | Label | What it means |
|---|---|---|
| 0.90–1.00 | **Critical** | Core vendor, highly sensitive data — assess immediately and frequently |
| 0.70–0.89 | **High** | Important vendor, significant exposure — needs regular assessment |
| 0.45–0.69 | **Medium** | Moderate reliance — standard due diligence cycle |
| 0.00–0.44 | **Low** | Minimal exposure — lighter assessment cadence |

Inherent risk is displayed in the vendor detail **Risk profile** band as a risk-level badge with the vendor tier and data sensitivity as drivers, alongside the residual score and RAG band. The gap between the two — for example, a high inherent risk paired with an amber residual score — is the value your assessment and controls program delivers.

## Assessment Scoring (Weighted Score)

When a vendor submits the questionnaire — and again on resubmission after a send-back — the **scoring engine** computes a compliance score from every auto-scorable answer. Review finalization does not recompute the score. This is the **residual risk** — risk that remains *after* the vendor's actual controls are evaluated.

### Step 1: Exclude Unscorable Question Types

Five question types are **not auto-scored** because they lack a machine-evaluable "right answer":

| Type | Reason |
|---|---|
| `FREE_TEXT` | Open-ended — needs human review |
| `FILE_UPLOAD` | Evidence files — needs human review |
| `DATE` | Context-dependent — no single "correct" date |
| `URL` | Context-dependent |
| `EMAIL` | Context-dependent |

These questions return a `null` compliance status and do not contribute to the score numerator or denominator. They must be reviewed manually by staff, who may create a manual finding if the answer is unsatisfactory.

### Step 2: Exclude N/A Responses

If the vendor marks a question **Not Applicable** (because it genuinely does not apply to their service), it is excluded from both the numerator and denominator of the score. This prevents irrelevant questions from unfairly dragging down a vendor's score.

> N/A responses are always excluded. Reviewers can raise a manual finding if an N/A answer is not acceptable.

### Step 3: Compare Each Response Against Its Expected Answer

For each remaining (auto-scorable, not-N/A) response, the engine compares the vendor's answer to the **expected answer** defined on the question:

| Question Type | Comparison |
|---|---|
| `YES_NO` | `"YES" === "YES"` → compliant (case-insensitive) |
| `MULTIPLE_CHOICE` | `"Option A" === "Option A"` → compliant, **or any-of**: the vendor's answer matches any entry in the accepted-answers list |
| `NUMERIC` | `256 === 256` → compliant (uses numeric coercion — `"256"` works) |
| `RATING` | Same as Numeric |
| `COMBOBOX` | `"ISO 27001" === "ISO 27001"` → compliant, **or any-of** (same as Multiple Choice) |
| `MULTI_SELECT` | `["A","B"] === ["A","B"]` → compliant (sorted, exact match, same length) |
| `CHECKBOX` | `true === true` → compliant (boolean parsing: `"yes"`, `"on"`, `"1"`, `"checked"` all parse to `true`) |

If a question has **no expected answer** (empty), it is excluded from both the numerator and denominator and requires manual review. For NUMERIC and RATING, leave the expected number blank for manual scoring; enter `0` only when zero is the accepted value.

A `null` answer (unanswered) is non-compliant when the question has an expected answer.

### Step 4: Apply the Risk Weight

Each question carries a **risk weight** that determines how much it contributes to the score:

| Risk Weight | Default Value | Description |
|---|---|---|
| `CRITICAL` | 10 | Essential control — failure represents high risk (e.g., "Does the vendor encrypt data at rest?") |
| `HIGH` | 6 | Important control with significant security impact (e.g., "Does the vendor perform penetration testing?") |
| `MEDIUM` | 3 | Standard due diligence question (e.g., "Does the vendor have a change management process?") |
| `LOW` | 1 | Supplementary or nice-to-have (e.g., "Does the vendor publish a transparency report?") |

Weight values are configurable in Admin → Scoring.

For each response:
- **Compliant** → earns the full risk weight (`weightedScore = weight, maxScore = weight`)
- **Non-compliant** → earns zero (`weightedScore = 0, maxScore = weight`)

### Step 5: The Weighted Score Formula

```
Total Score = sum(weightedScores) / sum(maxScores)
```

This produces a **0–1 ratio** displayed as a percentage (0%–100%). A score of `null` means no scorable questions exist (all N/A or all unscorable types).

### Worked Example

A 6-question assessment with questions weighted as shown below. The vendor answered questions 1-5; question 6 is an unscorable free text field (included here for illustration — it is excluded from the calculation).

| # | Question | Risk Weight | Answer | Expected | Compliant? | Weighted | Max |
|---|---|---|---|---|---|---|---|
| 1 | Encrypt data at rest? | CRITICAL (10) | Yes | Yes | ✓ | 10 | 10 |
| 2 | Penetration testing? | HIGH (6) | No | Yes | ✗ | 0 | 6 |
| 3 | MFA enforced? | CRITICAL (10) | Yes | Yes | ✓ | 10 | 10 |
| 4 | Background checks? | MEDIUM (3) | No | Yes | ✗ | 0 | 3 |
| 5 | Not Applicable | LOW (1) | N/A | — | — | 0 | 0 |
| 6 | Describe your IR plan | MEDIUM (3) | *free text* | — | — | 0 | 0 |

```
Total Score = (10 + 0 + 10 + 0) / (10 + 6 + 10 + 3) = 20 / 29 = 0.690 = 69%
```

- Question 5 is N/A — excluded from both numerator and denominator.
- Question 6 is FREE_TEXT — unscorable, excluded from both numerator and denominator.
- Questions 2 and 4 are non-compliant — they contribute 0 to the numerator but their full weight to the denominator, pulling the score down.
- **Result: 69% — Amber band.**

## RAG Classification

The computed score maps to a Red-Amber-Green band using configurable thresholds:

| Band | Default Threshold | Score Range | Meaning |
|---|---|---|---|
| **Green** | ≥ 85% | 85%–100% | Vendor meets expectations — low residual risk |
| **Amber** | 60%–84% | 60%–84% | Partial compliance — gaps exist, monitor and follow up |
| **Red** | < 60% | 0%–59% | Significant gaps — action needed, findings require remediation |
| **Unscored** | — | — | No auto-scorable questions answered |

The thresholds are configurable. If you want stricter scoring, raise the green threshold to 90%. If you tolerate more risk, lower it to 80%. The amber threshold must stay lower than the green threshold, and the Scoring form shows a live preview of the resulting bands as you edit them.

### RAG Colours

The score band colours are fixed: high scores green, medium scores orange, low scores red. The
thresholds are configurable; the colours are not. Risk severity and vendor tier badges use the fixed
four-colour palette: Critical red, High orange, Medium blue, Low neutral (Low bars and accents use
green). RAG colour tokens are used exclusively for score, compliance, and risk indicators; UI chrome
uses separate semantic tokens.

## Inherent Risk vs Residual Risk

The vendor detail **Risk profile** band shows both concepts together, along with a trend badge and a residual-score history chart:

- **Inherent (pre-assessment)** — risk-level badge derived from tier and data sensitivity, with those drivers shown beneath.
- **Residual (assessed)** — the overall score as a percentage with its RAG band and last assessed date.
- **Trend** — calculated across scored assessment history (see [Trend Direction](#trend-direction)).
- **Residual score history** — line chart of up to five scored assessments with scores and dates.

**How to read the gap:**
- **Inherent high (75%) → Residual 69%**: The vendor handles sensitive data but their controls have gaps. The residual score (69%, Amber) confirms that risk is *partially* mitigated but follow-up is needed.
- **Inherent high (75%) → Residual 92%**: The vendor is inherently high-risk in profile but their actual controls are strong. The residual score (92%, Green) indicates the risk is well-managed.
- **Inherent medium (50%) → no residual score yet**: A medium-risk vendor with no scored assessments shows no residual score until an assessment is submitted and scored; inherent risk remains the primary indicator.

The residual score is available once at least one assessment is **submitted and scored** (status Submitted, Under review, or Completed). Drafts, awaiting-vendor and in-progress assessments do not contribute. Until then, the inherent risk is the primary risk indicator.

## Compliance Radar

The vendor framework page defaults to **Domain comparison** bars: full domain names, the current scored assessment against the previous scored assessment with percentage-point deltas, and bars coloured with the configured RAG thresholds. A segmented **Radar** toggle switches to the **compliance radar**, which plots the same risk-weighted score per domain of a single framework as a secondary view. Where the control results list shows each control individually, the domain comparison and radar give an at-a-glance shape of which *areas* of the framework are strong or weak.

### Axes

Each axis is one **domain** of the selected framework:

- **ISO 27001** — A.5 Organizational, A.6 People, A.7 Physical, A.8 Technological
- **NIST CSF** — Govern, Identify, Protect, Detect, Respond, Recover
- **SOC 2** — the Trust Services Criteria (CC1–CC9, Availability, Confidentiality, etc.)
- **Essential Eight** — the eight mitigation strategies
- **Your own frameworks** — whatever `domain` value you assign to each control on import

### Data source

The framework view reads the latest **scored** assessment whose questions map to that framework's controls. The radar's previous series and the comparison's previous bars use the next most recent scored assessment that also maps questions to this framework:

- **Current** — the latest such assessment
- **Previous** — the one before it (only if it also mapped questions to this framework)

If there is only one scored assessment, the radar renders a single series with a note and comparison bars show no previous data. Radar axis labels use short codes while tooltips and the screen-reader table show full domain names; a threshold note explains the configured RAG bands.

### Weighting

The radar applies the exact same risk-weight formula as the overall score (see [Step 4](#step-4-apply-the-risk-weight)), but computed **within each domain**:

```
domainScore = sum(compliant weights in that domain) / sum(all weights in that domain)
```

Where each question's weight is `CRITICAL` = 10, `HIGH` = 6, `MEDIUM` = 3, `LOW` = 1 (configurable in Admin → Scoring). A CRITICAL control you fail pulls its domain's axis down far harder than a LOW control you fail — so the radar reads as a **residual risk rating**, not a flat compliance %.

The same exclusions apply as the overall score:

- **N/A responses** — excluded from numerator and denominator
- **Unscorable types** (`FREE_TEXT`, `FILE_UPLOAD`, `DATE`, `URL`, `EMAIL`) — excluded, since they have no machine-evaluable "right answer"
- **A question mapped to multiple controls** counts against each control's domain
- **Domains with no scorable questions** are omitted from the radar (so "not assessed" is never misread as 0%)

### Scale

The radius axis is a fixed **0–100%** scale. A "50%" always occupies the same position, so radars are directly comparable across frameworks and vendors.

### Current vs previous overlay

- **Solid polygon** = the current assessment
- **Dashed polygon** = the previous assessment
- A domain that was not assessed in the previous round appears as a gap in the dashed polygon

A shrinking polygon over time means a vendor is deteriorating; a growing one means their controls are improving.

### PDF report

The framework page has a **Download PDF report** action. Since a radar polygon cannot be navigated in print, the PDF renders the radar as a **domain compliance table** — `Domain | Current | Previous | Change` — alongside the per-control heatmap. The `Change` column (current minus previous) captures the improvement/regression the polygon implies, coloured green for gains and red for losses. A `—` marks domains that were not assessed in the previous round.

## Findings Reconciliation

After scoring, the engine reconciles findings — the non-compliant answers that need attention:

### Auto-Findings

For each **non-compliant** auto-scored response:
- A `Finding` record is created (or updated if one already exists for that response)
- **Severity** is derived from the question's risk weight (CRITICAL finding for a CRITICAL-weighted question, etc.)
- **Control codes** are populated from the question's framework mappings (e.g., ISO 27001 A.5.3, SOC 2 CC6.1)
- **Title** and **description** are populated from the question text and a standard message

### Reconciliation Behaviour

When the scoring engine re-runs (on vendor submission or resubmission after a send-back):

| Scenario | Behaviour |
|---|---|
| Response was **non-compliant, still non-compliant** | Finding upserted — status/resolution note preserved; a resolved finding is not re-raised |
| Response was **non-compliant, now compliant** | Finding deleted **only if** its status is `OPEN` |
| Response is **hidden by conditional logic** | Stored compliance/score fields are cleared; `OPEN` auto-finding deleted; closed (`REMEDIATED`/`RISK_ACCEPTED`) finding preserved as history |
| Response was **non-compliant, now compliant**, finding is `RISK_ACCEPTED` or `REMEDIATED` | Finding **preserved** — reviewer's decision stands |
| Response is **newly non-compliant** (previously compliant, hidden, or not applicable) | New finding created with `OPEN` status |
| Response becomes non-compliant again after becoming compliant and a previous finding was resolved | A new `OPEN` finding is created; the resolved finding and its note remain as history |
| **Manual finding** (no responseId) | Never touched by reconciliation |

> **Key design decision:** Once a reviewer accepts a risk or marks it as remediated, the engine will not re-open it or raise a duplicate while the answer remains non-compliant. Only `OPEN` findings are automatically cleaned up when the underlying answer becomes compliant or hidden. A fresh finding is created only when a compliant (or hidden/not-applicable) response later becomes non-compliant again. Closed findings on responses that become hidden remain as historical records, including their title and resolution note. This prevents the system from undoing deliberate reviewer decisions.

Hidden conditional responses are excluded from scores and compliance aggregates, and upgrading an instance with existing scored assessments marks a one-time recalculation pending; the scheduler or **Retry recalculation** on Admin → Scoring / Admin → Health backfills stored results.

### Manual Findings

Reviewers can create findings that are not tied to any auto-scored response:
- Unscorable responses (free text, file uploads) that contain concerning content
- Issues observed during review that are not question-specific
- General observations about the vendor's posture

Manual findings have no `responseId` and are completely unaffected by scoring reconciliation — they persist until manually updated or deleted.

## Vendor Aggregate Score

After each assessment is scored, the vendor's `overallScore` is updated to the score of its **most recently scored assessment**:

```
vendor.overallScore = score of the latest scored assessment
```

- Scored assessments are `SUBMITTED`, `UNDER_REVIEW`, or `COMPLETED`; drafts, awaiting-vendor, and in-progress assessments are excluded
- The `lastAssessedAt` timestamp is updated to that latest scored assessment's timestamp
- If a vendor has no scored assessments, `overallScore` is `null`
- Portfolio averages are the mean of each vendor's latest scored assessment, excluding vendors with no scored assessment

This means the vendor's displayed score on the vendor list, vendor detail, dashboard, portfolio overview, PDF reports, and exports reflects the **current residual risk picture** consistently across the app. Historical score history and trend still use prior scored assessments.

## Dashboard & Visualizations

The scoring system feeds multiple dashboard views:

| View | What it shows |
|---|---|
| **Vendor list** | Summary cards for total vendors, assessed/never-assessed, average score with quarter delta, and permission-gated open findings; vendor rows show a RAG percentage badge and card view shows a compact RAG score ring |
| **Dashboard top metrics** | Vendors monitored, open findings, assessments in flight, and average latest scored assessment score |
| **Dashboard risk posture toggle** | Trailing 12-month score trend with target line, or monthly new versus resolved findings |
| **Dashboard recent assessments & assessments created** | Latest non-draft assessments by activity and an **Assessments created** per-day chart (UTC) with a visible Y-axis and 7/30/90-day range |
| **Portfolio overview** | Summary strip, Needs attention triage, certificates & contracts, portfolio health distribution, risk by tier, coverage, open findings by severity, assessment status, highest-risk vendors, and top deficient controls |
| **Portfolio health** | RAG distribution across all scored vendors (Green/Amber/Red/Unscored) using configured thresholds |
| **Open findings by severity** | Findings broken down by severity (CRITICAL/HIGH/MEDIUM/LOW) |
| **Assessment status** | Assessment counts by lifecycle status, including overdue |
| **Risk by Tier** | Stacked RAG bars per vendor tier — see which tiers concentrate your risk |
| **Vendor Detail** | KPI strip, risk profile band (inherent risk level, residual score and band, trend direction, residual score history chart), domain score breakdown, assessment history, open findings preview, framework coverage, and certifications; the Compliance tab shows vendor/your compliance and latest assessment cards, a framework results explaining note, domain compliance bars with framework/domain control counts and RAG legend, framework compliance cards with assessed control and gap counts, and a responsibilities summary card |
| **Vendor Framework** | KPI strip (framework compliance, gaps, assessed controls, latest scored assessment), **Domain comparison** bars by default with **Radar** toggle, status overview with stacked RAG split, shared-responsibility control count, largest gap domain, unmapped-control note (coverage gaps are listed in Frameworks → Gaps; unmapped and unanswered controls both show as Not assessed here), and **Control results** grouped by domain with status labels, score pills, and control-detail links |
| **Compliance Radar** | Secondary toggle on the vendor framework page: risk-weighted domain compliance (0–100%) per framework, overlaying the current vs previous scored assessment with dashed previous series and full-name tooltips |
| **Domain Breakdown** | Risk-weighted compliance percentage per domain, grouped by framework |

### Trend Direction

The vendor's score history is analysed with a linear regression to determine trend:
- **Up** (slope > +0.005): Score improving over time — vendor is addressing findings
- **Stable** (slope between ±0.005): No meaningful change
- **Down** (slope < −0.005): Score deteriorating — may need escalation

## Configurable Parameters

All scoring parameters are managed in-app under **Admin → Scoring** (requires **Settings: manage** permission):

| Parameter | Default | Range |
|---|---|---|
| **CRITICAL weight** | 10 | Numeric (min 0) |
| **HIGH weight** | 6 | Numeric (min 0) |
| **MEDIUM weight** | 3 | Numeric (min 0) |
| **LOW weight** | 1 | Numeric (min 0) |
| **Green threshold** | 0.85 | 0–1 |
| **Amber threshold** | 0.60 | 0–1 |

"Not Applicable" answers are always excluded from scoring; there is no toggle. Changes to weights
and thresholds apply immediately to existing scores. If rescoring fails, a pending-recalculation
banner on **Admin → Scoring** and **Admin → Health** offers a retry action, and the scheduler also
retries automatically every five minutes with the current weights.

RAG visual colours are fixed design tokens. Only the thresholds and risk weights above are
configurable.

## Scoring via the API

The REST API exposes scores and findings:

| Endpoint | What it returns |
|---|---|
| `GET /api/v1/vendors` | List with `overallScore` per vendor (supports search, tier/tag/externalId filters, sort, and pagination) |
| `GET /api/v1/vendors/{id}` | Vendor details with owner/attachments and domain breakdown; assessment history requires `assessments:view` |
| `GET /api/v1/vendors/{id}/score` | Current score and domain breakdown; latest score and assessment count require `assessments:view` |
| `GET /api/v1/vendors/{id}/export` | Multi-section vendor CSV (risk summary, assessments, certifications, responsibilities, framework coverage, findings); assessment/finding sections require `assessments:view` |
| `GET /api/v1/assessments/{id}` | Assessment score, per-response compliance, evidence metadata, linked findings, and comments |
| `GET /api/v1/dashboard` | Vendor-level RAG distribution/average score; assessment/finding metrics require `assessments:view` |
| `GET /api/v1/findings` | Filter by `vendorId`, `severity`, and `status`, sort, and paginate |

See the [API Reference](../api-reference/overview) for full request/response schemas. The interactive Swagger UI at `/docs` provides live API documentation.

## Summary

| Concept | What it measures | How it's computed | When it updates |
|---|---|---|---|
| **Inherent Risk** | Pre-assessment risk from vendor profile | Average of tier weight and data sensitivity weight | On vendor create/update |
| **Assessment Score** | Compliance on a single questionnaire | Weighted ratio of compliant answers | On vendor submission/resubmission |
| **Residual Risk** | Post-assessment compliance/risk position | Shown as the weighted assessment score (higher is better compliance; lower residual risk) | On vendor submission/resubmission |
| **Vendor Overall Score** | Current compliance posture | Score of the latest scored assessment | On each assessment submission/resubmission |
| **Finding** | A specific non-compliant answer or observation | Auto-generated per non-compliant response or manually created | On vendor submission/resubmission |
| **Trend** | Direction of score movement over time | Linear regression on score history | On each vendor score refresh |
