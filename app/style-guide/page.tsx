import { Suspense } from "react";
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  Clock,
  Columns2,
  Download,
  ExternalLink,
  FileDown,
  Gauge,
  Hourglass,
  MessageSquare,
  MoreHorizontal,
  Palette,
  Pencil,
  Plus,
  RotateCcw,
  Save,
  Send,
  SlidersHorizontal,
  Trash2,
  Upload,
} from "lucide-react";

import { AssessmentStatusBadge } from "@/components/assessment-status-badge";
import { EmptyState } from "@/components/empty-state";
import { FilterBar } from "@/components/filter-bar";
import { InfoCallout } from "@/components/info-callout";
import { FilterField } from "@/components/filter-field";
import { PageHeader } from "@/components/page-header";
import { PageSkeleton } from "@/components/page-skeleton";
import { Pagination } from "@/components/pagination";
import { ProgressBar } from "@/components/progress-bar";
import { ScoreBadge } from "@/components/score-badge";
import { ScoreRing } from "@/components/score-ring";
import { SectionCard } from "@/components/section-card";
import { SettingsSection } from "@/components/settings-section";
import { TableFrame } from "@/components/data-table-shell";
import { ScoreStatCard, StatCard } from "@/components/stat-card";
import { StyleGuideErrorSample } from "@/components/style-guide-error-sample";
import { StyleGuideFormSamples } from "@/components/style-guide-form-samples";
import { StyleGuideInteractions } from "@/components/style-guide-interactions";
import { VendorRiskTrendChart } from "@/components/vendor-risk-trend-chart";
import { StyleGuideTable } from "@/components/style-guide-table";
import { TemplateStatusBadge } from "@/components/template-status-badge";
import { ThemeToggle } from "@/components/theme-toggle";
import { VendorTierBadge } from "@/components/vendor-tier-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { Link } from "@/components/ui/link";
import { MarkdownContent } from "@/components/markdown-content";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  FINDING_STATUS_LABELS,
  FINDING_STATUS_STYLES,
  FINDING_STATUSES,
  REVIEW_STATUS_STYLES,
  SEVERITY_LABELS,
  SEVERITY_STYLES,
} from "@/lib/schemas/assessment";
import { cn, formatDate, formatPercent } from "@/lib/utils";

export const metadata = {
  title: "Style guide",
};

const SECTIONS = [
  { id: "foundations", label: "Foundations" },
  { id: "components", label: "Components" },
  { id: "patterns", label: "Patterns" },
  { id: "accessibility", label: "Accessibility & RTL" },
  { id: "content", label: "Content & status" },
];

const COLOR_TOKENS = [
  { name: "background", className: "bg-background border-border" },
  { name: "foreground", className: "bg-foreground border-foreground" },
  { name: "card", className: "bg-card border-border" },
  { name: "muted", className: "bg-muted border-border" },
  { name: "primary", className: "bg-primary border-primary" },
  { name: "secondary", className: "bg-secondary border-border" },
  { name: "destructive", className: "bg-destructive border-destructive" },
  { name: "success", className: "bg-success border-success" },
  { name: "warning", className: "bg-warning border-warning" },
  { name: "info", className: "bg-info border-info" },
  { name: "RAG green", className: "bg-[var(--rag-green)] border-transparent" },
  { name: "RAG amber", className: "bg-[var(--rag-amber)] border-transparent" },
  { name: "RAG blue", className: "bg-[var(--rag-blue)] border-transparent" },
  { name: "RAG red", className: "bg-[var(--rag-red)] border-transparent" },
  {
    name: "RAG unscored",
    className: "bg-[var(--rag-unscored)] border-transparent",
  },
];

const TEXT_TOKENS = [
  { name: "primary-text", className: "text-primary-text" },
  { name: "success-text", className: "text-success-text" },
  { name: "warning-text", className: "text-warning-text" },
  { name: "info-text", className: "text-info-text" },
  { name: "destructive-text", className: "text-destructive-text" },
  { name: "rag-green-text", className: "text-[var(--rag-green-text)]" },
  { name: "rag-amber-text", className: "text-[var(--rag-amber-text)]" },
  { name: "rag-blue-text", className: "text-[var(--rag-blue-text)]" },
  { name: "rag-red-text", className: "text-[var(--rag-red-text)]" },
];

const TEMPLATE_STATUSES = ["DRAFT", "PUBLISHED", "ARCHIVED"] as const;

const RADII = [
  { name: "sm", className: "rounded-sm" },
  { name: "md", className: "rounded-md" },
  { name: "lg", className: "rounded-lg" },
  { name: "xl", className: "rounded-xl" },
  { name: "header", className: "rounded-header" },
];

const ASSESSMENT_STATUSES = [
  "DRAFT",
  "SENT",
  "IN_PROGRESS",
  "SUBMITTED",
  "UNDER_REVIEW",
  "COMPLETED",
];

const REVIEW_STATUSES = [
  { key: "APPROVED", label: "Approved" },
  { key: "CLARIFICATION_REQUESTED", label: "Clarification requested" },
  { key: "PENDING", label: "Pending" },
  { key: "UNANSWERED", label: "Unanswered" },
  { key: "NOT_APPLICABLE", label: "N/A" },
];

const SEVERITY_LEVELS = ["CRITICAL", "HIGH", "MEDIUM", "LOW"] as const;

const RISK_LEVELS = [
  {
    tier: "CRITICAL",
    label: "Critical",
    count: 2,
    width: 45,
    fill: "bg-[var(--rag-red)]",
  },
  {
    tier: "HIGH",
    label: "High",
    count: 5,
    width: 100,
    fill: "bg-[var(--rag-amber)]",
  },
  {
    tier: "MEDIUM",
    label: "Medium",
    count: 4,
    width: 78,
    fill: "bg-[var(--rag-blue)]",
  },
  {
    tier: "LOW",
    label: "Low",
    count: 3,
    width: 62,
    fill: "bg-[var(--rag-green)]",
  },
];

const STATUS_MEANINGS = [
  ["DRAFT", "Created but not sent to the vendor."],
  ["SENT", "Sent to the vendor; the questionnaire has not started."],
  ["IN_PROGRESS", "The vendor has started and is saving answers."],
  ["SUBMITTED", "The vendor submitted; internal review has not finalised."],
  ["UNDER_REVIEW", "Review and finalisation are in progress."],
  ["COMPLETED", "Finalised and counted in the completed window."],
] as const;

export default function StyleGuidePage() {
  return (
    <main
      id="main-content"
      className="mx-auto flex max-w-6xl flex-col gap-10 p-4 sm:p-8"
    >
      <PageHeader
        icon={Palette}
        title="Style guide"
        description="Living visual reference for the shared design system, built from the real components."
        actions={<ThemeToggle />}
      />

      <nav
        aria-label="Style guide sections"
        className="border-border/60 bg-card flex flex-wrap gap-1 rounded-xl border p-2 text-sm shadow-sm"
      >
        {SECTIONS.map((section) => (
          <a
            key={section.id}
            href={`#${section.id}`}
            className="hover:bg-muted rounded-md px-3 py-1.5 font-medium"
          >
            {section.label}
          </a>
        ))}
      </nav>

      <section id="foundations" className="flex scroll-mt-6 flex-col gap-4">
        <div>
          <h2 className="text-xl font-semibold">Foundations</h2>
          <p className="text-muted-foreground text-sm">
            Tokens, type, spacing, and radii that every composite inherits.
          </p>
        </div>

        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Colour tokens</CardTitle>
              <CardDescription>
                Use tokens, never raw hex values. Each colour has one job: RAG
                for data, semantic for workflow and feedback, neutral for
                metadata.
              </CardDescription>
            </CardHeader>
            <CardContent className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {COLOR_TOKENS.map((token) => (
                <div key={token.name} className="flex flex-col gap-1.5">
                  <div
                    className={cn(
                      "h-8 rounded-md border shadow-xs",
                      token.className,
                    )}
                  />
                  <span className="text-muted-foreground font-subtext text-xs">
                    {token.name}
                  </span>
                </div>
              ))}
              <div className="col-span-2 rounded-md border p-3 sm:col-span-3">
                <p className="font-subtext text-muted-foreground tracking-label text-xs font-bold uppercase">
                  Contrast text tokens
                </p>
                <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 font-mono text-xs">
                  {TEXT_TOKENS.map((token) => (
                    <span key={token.name} className={token.className}>
                      {token.name}
                    </span>
                  ))}
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Typography</CardTitle>
              <CardDescription>
                Poppins drives the UI. Geist is used for subtext, metadata,
                labels, and numbers. Keep the existing size scale.
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-3">
              <p className="text-2xl leading-tight font-semibold tracking-tight">
                Page title
              </p>
              <p className="text-sm">
                Body copy uses Poppins with a comfortable line height.
              </p>
              <p className="font-subtext text-muted-foreground tracking-label text-xs font-bold uppercase">
                Geist subtext label
              </p>
              <p className="font-subtext text-2xl leading-tight font-bold tabular-nums">
                1,248
              </p>
              <p className="font-mono text-sm">MRK-2026-0042</p>
              <p className="text-muted-foreground text-sm">
                Score {formatPercent(0.732)} · Due {formatDate("2026-12-18")}
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Radius</CardTitle>
              <CardDescription>
                Radius derives from the Appearance setting (10px default, 16px
                optional). The page header has a fixed 18px radius.
              </CardDescription>
            </CardHeader>
            <CardContent className="grid grid-cols-2 gap-3 sm:grid-cols-5">
              {RADII.map((radius) => (
                <div key={radius.name} className="flex flex-col gap-1.5">
                  <div
                    className={cn(
                      "bg-muted border-border/60 h-12 border",
                      radius.className,
                    )}
                  />
                  <span className="text-muted-foreground font-subtext text-xs">
                    {radius.name}
                  </span>
                </div>
              ))}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">
                Spacing and page width
              </CardTitle>
              <CardDescription>
                Cards use 24px body padding. Pages use the shared 72rem, 96rem,
                or full-width frame; do not add per-page width wrappers.
              </CardDescription>
            </CardHeader>
            <CardContent className="grid gap-3 text-sm">
              <div className="border-border/60 rounded-lg border p-3">
                <div className="bg-muted border-border/60 grid h-10 place-items-center rounded-md border border-dashed text-xs">
                  16px inner spacing
                </div>
              </div>
              <div className="border-border/60 rounded-xl border p-6">
                <div className="bg-muted border-border/60 grid h-10 place-items-center rounded-md border border-dashed text-xs">
                  24px card padding
                </div>
              </div>
              <p className="text-muted-foreground text-xs">
                Section gaps are 16px inside groups and 24px between page
                regions.
              </p>
            </CardContent>
          </Card>
        </div>
      </section>

      <section id="components" className="flex scroll-mt-6 flex-col gap-4">
        <div>
          <h2 className="text-xl font-semibold">Components</h2>
          <p className="text-muted-foreground text-sm">
            Primitive variants and the shared composites that compose them.
          </p>
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Buttons</CardTitle>
            <CardDescription>
              Variants extend one primitive through tokens. Action buttons carry
              a leading icon and keep a visible text label; filters use outline
              + the sliders icon.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-5">
            <div className="flex flex-wrap items-center gap-3">
              <Button>Default</Button>
              <Button variant="secondary">Secondary</Button>
              <Button variant="outline">Outline</Button>
              <Button variant="ghost">Ghost</Button>
              <Button variant="destructive">Destructive</Button>
              <Button variant="link">Link</Button>
              <Button size="sm">Small</Button>
              <Button size="lg">Large</Button>
              <Button disabled>Disabled</Button>
              <Button variant="outline" size="icon" aria-label="More actions">
                <MoreHorizontal aria-hidden="true" className="size-4" />
              </Button>
            </div>
            <div className="flex flex-col gap-2">
              <p className="text-muted-foreground font-subtext tracking-label text-xs font-bold uppercase">
                List and detail actions
              </p>
              <div className="flex flex-wrap items-center gap-3">
                <Button variant="outline">
                  <Columns2 aria-hidden="true" className="size-4" />
                  Compare
                </Button>
                <Button variant="outline">
                  <Download aria-hidden="true" className="size-4" />
                  Export
                </Button>
                <Button variant="outline">
                  <Upload aria-hidden="true" className="size-4" />
                  Import
                </Button>
                <Button variant="outline">
                  <Send aria-hidden="true" className="size-4" />
                  Bulk send
                </Button>
                <Button>
                  <Plus aria-hidden="true" className="size-4" />
                  New vendor
                </Button>
              </div>
            </div>
            <div className="flex flex-col gap-2">
              <p className="text-muted-foreground font-subtext tracking-label text-xs font-bold uppercase">
                Filters and save actions
              </p>
              <div className="flex flex-wrap items-center gap-3">
                <Button variant="outline">
                  <SlidersHorizontal aria-hidden="true" className="size-4" />
                  Filter
                </Button>
                <Button>
                  <Plus aria-hidden="true" className="size-4" />
                  New assessment
                </Button>
                <Button>
                  <Save aria-hidden="true" className="size-4" />
                  Save changes
                </Button>
                <Button variant="destructive">
                  <Trash2 aria-hidden="true" className="size-4" />
                  Delete
                </Button>
              </div>
            </div>
            <div className="flex flex-col gap-2">
              <p className="text-muted-foreground font-subtext tracking-label text-xs font-bold uppercase">
                Edit and secondary actions
              </p>
              <div className="flex flex-wrap items-center gap-3">
                <Button variant="outline">
                  <Pencil aria-hidden="true" className="size-4" />
                  Edit
                </Button>
                <Button variant="outline">
                  <RotateCcw aria-hidden="true" className="size-4" />
                  Reopen
                </Button>
                <Button variant="outline">
                  <FileDown aria-hidden="true" className="size-4" />
                  Download PDF
                </Button>
                <Button variant="outline">
                  <ExternalLink aria-hidden="true" className="size-4" />
                  External link
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Badges and status</CardTitle>
            <CardDescription>
              Status is semantic and must not rely on colour alone. Workflow
              badges use semantic tokens; risk-level and score badges use the
              fixed RAG palette; metadata stays neutral.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <div className="flex flex-wrap items-center gap-2">
              <Badge>Default</Badge>
              <Badge variant="secondary">Secondary</Badge>
              <Badge variant="outline">Outline</Badge>
              <Badge variant="destructive">Destructive</Badge>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {ASSESSMENT_STATUSES.map((status) => (
                <AssessmentStatusBadge key={status} status={status} />
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {REVIEW_STATUSES.map((status) => (
                <Badge
                  key={status.key}
                  variant="secondary"
                  className={cn("text-xs", REVIEW_STATUS_STYLES[status.key])}
                >
                  {status.label}
                </Badge>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-subtext text-muted-foreground tracking-label text-xs font-bold uppercase">
                Template status
              </span>
              {TEMPLATE_STATUSES.map((status) => (
                <TemplateStatusBadge key={status} status={status} />
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-subtext text-muted-foreground tracking-label text-xs font-bold uppercase">
                Findings
              </span>
              {FINDING_STATUSES.map((status) => (
                <Badge
                  key={status}
                  variant="secondary"
                  className={cn("text-xs", FINDING_STATUS_STYLES[status])}
                >
                  {FINDING_STATUS_LABELS[status]}
                </Badge>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-subtext text-muted-foreground tracking-label text-xs font-bold uppercase">
                Finding severity
              </span>
              {SEVERITY_LEVELS.map((severity) => (
                <Badge
                  key={severity}
                  variant="secondary"
                  className={cn("text-xs", SEVERITY_STYLES[severity])}
                >
                  {SEVERITY_LABELS[severity]}
                </Badge>
              ))}
            </div>
            <div className="flex flex-col gap-3">
              {RISK_LEVELS.map((level) => (
                <div key={level.tier} className="flex items-center gap-3">
                  <div className="w-24 shrink-0">
                    <VendorTierBadge tier={level.tier} label={level.label} />
                  </div>
                  <div className="bg-muted h-2 flex-1 rounded-full">
                    <div
                      className={cn("h-full rounded-full", level.fill)}
                      style={{ width: `${level.width}%` }}
                    />
                  </div>
                  <span className="text-muted-foreground w-4 text-end text-sm tabular-nums">
                    {level.count}
                  </span>
                </div>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="secondary">System</Badge>
              <Badge variant="outline">Custom</Badge>
              <span className="bg-primary/10 text-primary-text grid size-8 place-items-center rounded-full text-xs font-semibold">
                AD
              </span>
              <span className="bg-success/10 text-success-text grid size-8 place-items-center rounded-full text-xs font-semibold">
                RE
              </span>
              <span className="bg-warning/10 text-warning-text grid size-8 place-items-center rounded-full text-xs font-semibold">
                VI
              </span>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Progress and scores</CardTitle>
            <CardDescription>
              Always pair the bar, badge, or ring with a readable value.
              Workflow progress uses semantic tokens; score and compliance bars
              use the fixed RAG palette.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-5 sm:grid-cols-2">
            <div className="flex flex-col gap-4">
              <div className="flex flex-col gap-2">
                <p className="text-muted-foreground font-subtext tracking-label text-xs font-bold uppercase">
                  Workflow progress
                </p>
                <div className="flex min-w-0 items-center gap-2">
                  <div className="flex-1">
                    <ProgressBar value={64} label="Progress" tone="accent" />
                  </div>
                  <span className="text-muted-foreground w-9 text-end text-xs tabular-nums">
                    64%
                  </span>
                </div>
                <div className="flex min-w-0 items-center gap-2">
                  <div className="flex-1">
                    <ProgressBar value={25} label="Progress" tone="info" />
                  </div>
                  <span className="text-muted-foreground w-9 text-end text-xs tabular-nums">
                    25%
                  </span>
                </div>
                <div className="flex min-w-0 items-center gap-2">
                  <div className="flex-1">
                    <ProgressBar value={100} label="Progress" tone="success" />
                  </div>
                  <span className="text-muted-foreground w-9 text-end text-xs tabular-nums">
                    100%
                  </span>
                </div>
              </div>
              <div className="flex flex-col gap-2">
                <p className="text-muted-foreground font-subtext tracking-label text-xs font-bold uppercase">
                  Score and compliance bars
                </p>
                <div className="flex min-w-0 items-center gap-2">
                  <div className="flex-1">
                    <ProgressBar value={93} label="Score" tone="rag-green" />
                  </div>
                  <span className="text-muted-foreground w-9 text-end text-xs tabular-nums">
                    93%
                  </span>
                </div>
                <div className="flex min-w-0 items-center gap-2">
                  <div className="flex-1">
                    <ProgressBar value={74} label="Score" tone="rag-amber" />
                  </div>
                  <span className="text-muted-foreground w-9 text-end text-xs tabular-nums">
                    74%
                  </span>
                </div>
                <div className="flex min-w-0 items-center gap-2">
                  <div className="flex-1">
                    <ProgressBar value={42} label="Score" tone="rag-red" />
                  </div>
                  <span className="text-muted-foreground w-9 text-end text-xs tabular-nums">
                    42%
                  </span>
                </div>
              </div>
              <div className="flex flex-col gap-2">
                <p className="text-muted-foreground font-subtext tracking-label text-xs font-bold uppercase">
                  Coverage freshness
                </p>
                <div className="flex min-w-0 items-center gap-2">
                  <div className="flex-1">
                    <ProgressBar
                      value={75}
                      label="Assessed in window"
                      tone="rag-green"
                    />
                  </div>
                  <span className="text-muted-foreground w-12 text-end text-xs tabular-nums">
                    18 / 24
                  </span>
                </div>
                <div className="flex min-w-0 items-center gap-2">
                  <div className="flex-1">
                    <ProgressBar value={17} label="Stale" tone="rag-amber" />
                  </div>
                  <span className="text-muted-foreground w-12 text-end text-xs tabular-nums">
                    4 / 24
                  </span>
                </div>
                <div className="flex min-w-0 items-center gap-2">
                  <div className="flex-1">
                    <ProgressBar
                      value={8}
                      label="Never assessed"
                      tone="rag-red"
                    />
                  </div>
                  <span className="text-muted-foreground w-12 text-end text-xs tabular-nums">
                    2 / 24
                  </span>
                </div>
                <p className="text-muted-foreground text-xs">
                  Coverage freshness, not vendor compliance: assessed in window
                  green, stale amber, never assessed red.
                </p>
              </div>
            </div>
            <div className="flex flex-col gap-4">
              <div className="flex flex-wrap items-center gap-3">
                <ScoreBadge score={0.93} />
                <ScoreBadge score={0.74} />
                <ScoreBadge score={0.42} />
                <ScoreBadge score={null} />
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <ScoreRing score={0.93} ariaLabel="Overall score: 93%" />
                <ScoreRing score={0.74} ariaLabel="Overall score: 74%" />
                <ScoreRing score={0.42} ariaLabel="Overall score: 42%" />
                <ScoreRing score={null} ariaLabel="Not scored" />
              </div>
              <div className="bg-muted/30 border-border/60 rounded-lg border px-4 py-3">
                <VendorRiskTrendChart
                  points={[
                    {
                      id: "t1",
                      score: 0.62,
                      scoreLabel: "62%",
                      dateLabel: "Jan 25",
                    },
                    {
                      id: "t2",
                      score: 0.68,
                      scoreLabel: "68%",
                      dateLabel: "Jun 25",
                    },
                    {
                      id: "t3",
                      score: 0.65,
                      scoreLabel: "65%",
                      dateLabel: "Nov 25",
                    },
                    {
                      id: "t4",
                      score: 0.71,
                      scoreLabel: "71%",
                      dateLabel: "Jun 26",
                    },
                    {
                      id: "t5",
                      score: 0.74,
                      scoreLabel: "74%",
                      dateLabel: "Nov 26",
                    },
                  ]}
                  ariaLabel="Residual score history improving from 62% to 74%"
                />
              </div>
            </div>
          </CardContent>
        </Card>

        <StyleGuideFormSamples />

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Links and markdown</CardTitle>
            <CardDescription>
              Inline links use the shared Link primitive with a visible focus
              ring. Markdown blocks use MarkdownContent so headings, lists,
              tables, and code share one token-based style.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-2 text-sm">
              <p className="text-muted-foreground">
                Primary link:{" "}
                <Link href="#foundations">Jump to foundations</Link>
              </p>
              <p className="text-muted-foreground">
                Muted link:{" "}
                <Link href="#components" variant="muted">
                  Browse components
                </Link>
              </p>
            </div>
            <MarkdownContent
              className="border-border/60 rounded-lg border p-4"
              markdown={
                "**Markdown** blocks share one stylesheet.\n\n- Lists use token spacing\n- [Links](#foundations) stay readable\n\n`inline code` uses the mono font."
              }
            />
          </CardContent>
        </Card>

        <StyleGuideTable />

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Overlays and feedback</CardTitle>
            <CardDescription>
              Sheets keep the page in context. Destructive actions always ask
              for confirmation. Row actions use the ellipsis menu. Toasts use
              the shared larger card with a semantic icon tint.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <StyleGuideInteractions />
          </CardContent>
        </Card>

        <div className="grid gap-3 lg:grid-cols-3">
          <InfoCallout title="Definition pattern">
            Use InfoCallout for definitions, explanations, and warning notes
            instead of ad hoc tinted paragraphs.
          </InfoCallout>
          <InfoCallout tone="warning" title="Attention note">
            Use the warning tone for conditions that need follow-up.
          </InfoCallout>
          <InfoCallout tone="neutral" title="Neutral note">
            Use the neutral tone for supplementary context and definitions.
          </InfoCallout>
        </div>

        <EmptyState
          icon="vendors"
          title="No vendors yet"
          description="Add a vendor to start tracking third-party risk."
          compact
          action={
            <Button size="sm">
              <Plus aria-hidden="true" className="size-4" />
              Add vendor
            </Button>
          }
        />

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <EmptyState
            compact
            icon="calendar"
            title="No upcoming dates"
            description="Obligations and reviews appear here."
          />
          <EmptyState
            compact
            icon="badges"
            title="No badges yet"
            description="Upload certifications to display."
          />
          <EmptyState
            compact
            icon="documents"
            title="No documents yet"
            description="Policies and reports appear here."
          />
          <EmptyState
            compact
            icon="users"
            title="No staff yet"
            description="Invite staff to assign roles."
          />
        </div>
      </section>

      <section id="patterns" className="flex scroll-mt-6 flex-col gap-4">
        <div>
          <h2 className="text-xl font-semibold">Patterns</h2>
          <p className="text-muted-foreground text-sm">
            Reusable page recipes. Prefer these composites over rebuilding the
            markup on each page.
          </p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard
            label="Vendors tracked"
            value={55}
            icon={<Building2 aria-hidden="true" className="size-4" />}
            tone="neutral"
            note="Across 12 frameworks"
          />
          <StatCard
            label="In progress"
            value={7}
            icon={<Clock aria-hidden="true" className="size-4" />}
            tone="accent"
            note="Across 6 vendors"
          />
          <StatCard
            label="Awaiting vendor"
            value={4}
            icon={<Hourglass aria-hidden="true" className="size-4" />}
            tone="warning"
            note="Oldest 6 days"
          />
          <StatCard
            label="Completed"
            value={28}
            icon={<CheckCircle2 aria-hidden="true" className="size-4" />}
            tone="success"
            note="Last 12 months"
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
          <StatCard
            label="Open findings"
            value={3}
            icon={<AlertTriangle aria-hidden="true" className="size-4" />}
            tone="warning"
            note="Summary KPI warning tone"
          />
          <StatCard
            label="Application health"
            value="Operational"
            icon={<CheckCircle2 aria-hidden="true" className="size-4" />}
            tone="success"
            note="String KPI value"
          />
          <ScoreStatCard
            label="Average score"
            score={0.82}
            icon={<Gauge aria-hidden="true" className="size-4" />}
            tone="accent"
            note="Latest scored assessment"
            thresholds={{ green: 0.85, amber: 0.6 }}
          />
          <StatCard
            label="Overall score"
            leading={<ScoreRing score={0.82} ariaLabel="Overall score: 82%" />}
            tone="accent"
            note="Leading slot with no value"
          />
          <StatCard
            label="Unscored vendors"
            value={null}
            icon={<Building2 aria-hidden="true" className="size-4" />}
            tone="neutral"
            note="Empty value glyph"
          />
        </div>

        <SectionCard
          title="Section card"
          description="Presentation-only shell for grouped content."
          actions={
            <Button type="button" variant="outline" size="sm">
              Action
            </Button>
          }
        >
          <p className="text-muted-foreground text-sm">
            The body keeps the current 24px padding unless the section is flush.
            Use this for content groups that are not settings sections.
          </p>
        </SectionCard>

        <SettingsSection
          icon={MessageSquare}
          title="Settings section"
          description="Admin sections share one tinted head band."
        >
          <FormField
            label="Setting"
            htmlFor="sg-settings-example"
            className="max-w-sm"
          >
            <Input id="sg-settings-example" placeholder="Value" />
          </FormField>
        </SettingsSection>

        <FilterBar
          trailing={
            <>
              <Button type="button" variant="outline" size="sm">
                <SlidersHorizontal aria-hidden="true" className="size-4" />
                Filter
              </Button>
              <div
                role="group"
                aria-label="Scope sample"
                className="border-border/60 inline-flex items-center rounded-lg border p-0.5"
              >
                <span
                  aria-current="page"
                  className="bg-muted text-foreground rounded-md px-3 py-1.5 text-sm font-medium"
                >
                  All
                </span>
                <span className="text-muted-foreground px-3 py-1.5 text-sm font-medium">
                  Mine
                </span>
                <span className="text-muted-foreground px-3 py-1.5 text-sm font-medium">
                  Overdue
                </span>
              </div>
            </>
          }
        >
          <FilterField label="Search" htmlFor="sg-filter-search">
            <Input
              id="sg-filter-search"
              placeholder="Title or vendor..."
              className="w-48"
            />
          </FilterField>
          <FilterField label="Status" htmlFor="sg-filter-status">
            <Select defaultValue="all">
              <SelectTrigger id="sg-filter-status" className="w-40">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All statuses</SelectItem>
                <SelectItem value="SENT">Awaiting vendor</SelectItem>
                <SelectItem value="IN_PROGRESS">In progress</SelectItem>
                <SelectItem value="COMPLETED">Completed</SelectItem>
              </SelectContent>
            </Select>
          </FilterField>
        </FilterBar>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              Loading and error states
            </CardTitle>
            <CardDescription>
              Route loading files compose the PageSkeleton presets; error
              boundaries share RouteError for a consistent retry affordance.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <div className="border-border/60 rounded-lg border p-4">
              <PageSkeleton>
                <PageSkeleton.Title width="w-40" />
                <PageSkeleton.FieldGrid rows={2} />
              </PageSkeleton>
            </div>
            <StyleGuideErrorSample />
          </CardContent>
        </Card>

        <div className="flex flex-col gap-2">
          <p className="font-subtext text-muted-foreground tracking-label text-xs font-bold uppercase">
            TableFrame
          </p>
          <TableFrame>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Name</TableHead>
                  <TableHead>Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                <TableRow>
                  <TableCell>Example row</TableCell>
                  <TableCell>
                    <Badge variant="secondary">Active</Badge>
                  </TableCell>
                </TableRow>
              </TableBody>
            </Table>
          </TableFrame>
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Pagination</CardTitle>
            <CardDescription>
              Use the shared Pagination with showRange on list pages so the
              summary and Previous/Next controls stay consistent.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Suspense fallback={<div className="h-9" />}>
              <Pagination
                page={1}
                pageSize={10}
                totalCount={24}
                itemLabel="assessments"
                showRange
              />
            </Suspense>
          </CardContent>
        </Card>
      </section>

      <section id="accessibility" className="flex scroll-mt-6 flex-col gap-4">
        <div>
          <h2 className="text-xl font-semibold">Accessibility &amp; RTL</h2>
          <p className="text-muted-foreground text-sm">
            These are release criteria, not optional polish.
          </p>
        </div>

        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">
                Focus, labels, and contrast
              </CardTitle>
              <CardDescription>
                Focus uses the ring token. Icon-only buttons need an accessible
                name. Test the saved primary against its foreground; the default
                indigo passes, but some custom accents do not.
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-4">
              <div className="flex flex-wrap items-center gap-3">
                <Button>Focusable button</Button>
                <Button variant="outline" size="icon" aria-label="Open actions">
                  <MoreHorizontal aria-hidden="true" className="size-4" />
                </Button>
              </div>
              <FormField
                label="Email"
                htmlFor="sg-focus-email"
                className="max-w-sm"
              >
                <Input id="sg-focus-email" type="email" />
              </FormField>
              <p className="text-muted-foreground text-sm">
                Tinted badges use the semantic colour on a low-opacity tint.
                Check contrast when the primary accent is customised; the
                default palette is tuned for this treatment. Do not rely on a
                coloured border or background alone to communicate status.
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">
                RTL and logical spacing
              </CardTitle>
              <CardDescription>
                Arabic sets the document direction to RTL. Use logical
                properties so layouts mirror without special cases.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div dir="rtl" className="border-border/60 rounded-xl border p-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-medium">
                    نموذج من اليمين إلى اليسار
                  </span>
                  <Badge variant="secondary">RTL</Badge>
                </div>
                <p className="text-muted-foreground mt-2 text-sm">
                  Use <code>text-end</code>, <code>ms-*</code>,{" "}
                  <code>me-*</code>, <code>ps-*</code>, and <code>pe-*</code>.
                </p>
              </div>
            </CardContent>
          </Card>
        </div>
      </section>

      <section id="content" className="flex scroll-mt-6 flex-col gap-4">
        <div>
          <h2 className="text-xl font-semibold">Content &amp; status</h2>
          <p className="text-muted-foreground text-sm">
            Keep wording and status semantics consistent across every surface.
          </p>
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Status vocabulary</CardTitle>
            <CardDescription>
              The status badge is the source of truth. “Awaiting vendor” is the
              display label for the stored <code>SENT</code> status.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="overflow-x-auto">
              <Table className="min-w-[560px]">
                <TableHeader>
                  <TableRow>
                    <TableHead>Status</TableHead>
                    <TableHead>Meaning</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {STATUS_MEANINGS.map(([status, meaning]) => (
                    <TableRow key={status}>
                      <TableCell>
                        <AssessmentStatusBadge status={status} />
                      </TableCell>
                      <TableCell className="text-muted-foreground text-sm">
                        {meaning}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </CardContent>
        </Card>

        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">RAG palette</CardTitle>
              <CardDescription>
                RAG is data-only: scores, compliance bands, severity, risk
                indicators, and coverage freshness. Never use it for workflow
                status, workflow progress, chrome, or metadata.
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-3 text-sm">
              <p>
                The palette is fixed. Risk indicators, severity accents, and the
                risk bars use{" "}
                <strong>
                  Critical red, High orange, Medium blue, Low green
                </strong>{" "}
                because higher risk is worse.
              </p>
              <p>
                Risk-level badges use the same colours, with{" "}
                <strong>Low rendered as neutral</strong>. Coverage freshness
                uses RAG with the opposite direction: assessed in the window
                green, stale amber, never assessed red.
              </p>
              <p>
                Scores use the reverse direction:{" "}
                <strong>high green, medium amber, low red</strong>. The score
                thresholds live in Admin → Scoring.
              </p>
              <p>
                Workflow statuses, review progress, findings, and feedback use
                the semantic primary, warning, info, success, muted, and
                destructive tokens only — never RAG classes. Metadata badges
                stay neutral.
              </p>
              <p className="text-muted-foreground">
                Blue is the Medium risk level, not a score band. Only Primary
                and Secondary are configurable in Appearance; RAG is a semantic
                system, not branding.
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Do and avoid</CardTitle>
              <CardDescription>
                These are the rules that most often prevent visual drift.
              </CardDescription>
            </CardHeader>
            <CardContent className="grid gap-4 sm:grid-cols-2">
              <div>
                <p className="text-success-text mb-2 text-sm font-semibold">
                  Do
                </p>
                <ul className="text-muted-foreground list-disc space-y-1 ps-4 text-sm">
                  <li>Use tokens and shared composites.</li>
                  <li>
                    Keep RAG for data, semantic for workflow, neutral for
                    metadata.
                  </li>
                  <li>Keep 24px card padding and the current type scale.</li>
                  <li>Hide gated controls instead of disabling them.</li>
                  <li>Keep sorting, filters, and empty states intact.</li>
                  <li>Use logical properties for RTL.</li>
                </ul>
              </div>
              <div>
                <p className="text-destructive-text mb-2 text-sm font-semibold">
                  Avoid
                </p>
                <ul className="text-muted-foreground list-disc space-y-1 ps-4 text-sm">
                  <li>Raw hex, arbitrary spacing, or new radii.</li>
                  <li>Recreating page headers, cards, or tables.</li>
                  <li>
                    Using RAG for buttons, chrome, workflow status, or workflow
                    progress.
                  </li>
                  <li>
                    Using semantic status colours for scores or risk bands.
                  </li>
                  <li>Colour-only status or progress.</li>
                  <li>Hardcoded strings or English-only dates.</li>
                </ul>
              </div>
            </CardContent>
          </Card>
        </div>
      </section>

      <footer className="border-border/60 text-muted-foreground border-t pt-4 text-xs">
        Developer reference: <code>STYLEGUIDE.md</code> · operational rules:{" "}
        <code>AGENTS.md</code> · implementation:{" "}
        <code>app/style-guide/page.tsx</code>
      </footer>
    </main>
  );
}
