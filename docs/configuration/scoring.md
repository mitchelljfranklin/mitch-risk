# Scoring Configuration

Scoring weights and RAG thresholds are configurable under **Admin → Scoring** (requires **Settings: manage** permission).

> For a complete walkthrough of the scoring methodology — including inherent risk, worked examples, findings reconciliation, and the relationship between inherent and residual risk — see the [Scoring Methodology](../user-guides/scoring) guide.

## Risk weights

Each question carries a risk weight that determines its impact on the overall assessment score:

| Weight | Default | When to use |
|---|---|---|
| **Critical** | 10 | Answer would be deal-breaking if non-compliant |
| **High** | 6 | Core security or compliance requirements |
| **Medium** | 3 | Standard due diligence questions |
| **Low** | 1 | Supplementary or nice-to-have questions |

## RAG thresholds

The overall score maps to a red-amber-green band:

| Band | Default | Meaning |
|---|---|---|
| **Green** | ≥ 85% | Vendor meets expectations |
| **Amber** | 60% – 84% | Some gaps — monitor closely |
| **Red** | < 60% | Significant risks — action needed |
| **Unscored** | null | No scorable questions answered |

Thresholds are configurable — e.g. if you want stricter scoring, raise the green threshold to 90%. The amber threshold must be lower than the green threshold, and the Scoring form shows a live preview of the resulting bands. Changes apply immediately to existing scores.

If rescoring existing assessments fails after a weight change, the new weights stay saved and a pending-recalculation warning appears on **Admin → Scoring** and **Admin → Health**. Use its retry button or wait for the scheduler, which retries automatically every five minutes with the current weights.

## Conditional (hidden) questions

Responses to questions hidden by conditional logic are excluded from the score, compliance aggregates, and auto-findings. When a response becomes hidden, rescoring clears its stored compliance/score fields and removes any `OPEN` auto-finding. Closed auto-findings (`REMEDIATED` or `RISK_ACCEPTED`) are preserved as historical records, including their title and resolution note, so reviewer decisions are not destroyed; if the question later becomes visible and non-compliant again, a new `OPEN` finding is raised.

Upgrading an instance that already has scored assessments marks a one-time scoring recalculation pending. The scheduler backfills stored scores, response compliance, compliance aggregates, and `OPEN` auto-findings automatically, or an administrator can use **Retry recalculation** on **Admin → Scoring** or **Admin → Health**. External schedulers trigger the same backfill through `GET /api/cron/run`.

## Formula

```
For each response:
  if N/A → excluded from score
  if no expected answer → excluded (manual review)
  if answer matches expected → contributes full risk weight
  if answer does not match → contributes 0, generates a finding
  if unscorable (Free Text, File Upload, etc.) → excluded

Total Score = sum(weighted scores) / sum(max scores)
              (0.0 – 1.0 ratio)
```

## N/A responses

Questions answered "Not Applicable" are always excluded from the score denominator. They never count as non-compliant; reviewers can raise a manual finding if an N/A answer is not acceptable.

## RAG colours

The score band colours are fixed. The thresholds are configurable under **Admin → Scoring**; the
colours are not. Scores use green for high, orange for medium, and red for low. Risk severity and
vendor tier use the fixed four-colour palette: Critical red, High orange, Medium blue, Low neutral.

> RAG colour tokens (`--rag-green`, `--rag-amber`, `--rag-blue`, `--rag-red`) are **only** for
> score, compliance, and risk indicators. UI chrome like success/error badges uses separate
> semantic tokens (`--success`, `--warning`, `--info`, `--destructive`).
