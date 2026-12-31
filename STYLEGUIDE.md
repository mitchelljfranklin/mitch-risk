# Mitch-Risk style guide

**Status:** living developer reference
**Live showcase:** `/style-guide`
**Operational contract:** `AGENTS.md`
**Historical revamp plan:** `UIRevamp.md`

This guide is the visual and component reference for the Mitch-Risk application. It documents
the patterns that are already implemented so that new screens, reviews, and QA checks use the
same language. `AGENTS.md` remains the binding rulebook; this guide explains how the rules look
and feel in practice.

When a UI change adds a new token, component, or pattern, update this guide and the live
showcase in the same batch.

---

## 1. Principles

1. **Tokens, not literals.** Use semantic CSS variables and Tailwind token classes. No raw hex,
   arbitrary spacing, or one-off radii.
2. **Compose, don't rebuild.** Use `PageHeader`, `SectionCard`, `SettingsSection`, `FilterBar`,
   `DataTableShell`, `StatCard`, `EmptyState`, and the shadcn primitives.
3. **Simple and easy to manage.** Prefer fewer, connected screens over extra configuration.
4. **Permissions are part of the design.** Hide gated controls; never leave a disabled control
   that implies the user has access.
5. **Status is semantic.** Status is communicated by label and shape, not colour alone. RAG is
   reserved for score, compliance, severity, risk, and coverage-freshness indicators.
6. **Design for translation.** No hardcoded UI strings on production surfaces (`/style-guide` is
   an English-only developer showcase). Use logical properties, ICU plurals, and formatted dates.
7. **Preserve function while restyling.** Sorting, filters, pagination, empty states, row links,
   and server-action feedback must survive a visual change.

---

## 2. Foundations

### Typography

| Role | Family | Classes |
| --- | --- | --- |
| UI text | Poppins | default `font-sans` |
| Subtext, labels, metadata, numbers | Geist | `font-subtext` |
| Code and identifiers | Geist Mono | `font-mono` |

- Keep the existing size scale. Do not shrink body text to fit a design.
- Page titles use `text-2xl font-semibold tracking-tight`.
- Major region headings on long-form pages and the showcase use `text-xl font-semibold`; card and
  section titles use `text-base font-semibold`.
- Uppercase labels use `font-subtext text-xs font-bold tracking-label uppercase`.
- Numbers that align in tables or stat cards use `tabular-nums`.
- Status labels use sentence case: “Awaiting vendor”, “In progress”, “Under review”.

### Colour

Use CSS-variable tokens. The main roles are:

- `background`, `foreground`
- `card`, `card-foreground`
- `popover`, `popover-foreground`
- `primary`, `primary-foreground`, `primary-text`
- `secondary`, `secondary-foreground`
- `muted`, `muted-foreground`
- `accent`, `accent-foreground`
- `destructive`
- `border`, `input`, `ring`
- `success`, `warning`, `info`
- `sidebar` tokens
- layout tokens: `--app-header-height` (sticky header height; use it for sticky offsets below the header)
- `--rag-green`, `--rag-amber`, `--rag-blue`, `--rag-red`, `--rag-unscored`
- contrast text tokens: `--primary-text`, `--success-text`, `--warning-text`, `--info-text`,
  `--destructive-text`, and the `--rag-*-text` tokens

Rules:

- Colour has three families and each has one job: **RAG data**, **semantic workflow/feedback**, and
  **neutral metadata**. Never borrow a colour from another family.
- RAG is data-only: scores, compliance bands, severity, risk indicators, and coverage freshness.
  Do not use RAG for buttons, navigation, generic feedback, workflow status, or workflow progress.
- Workflow status and progress use semantic tokens only (`primary`, `warning`, `info`, `success`,
  `muted`, `destructive`); never apply RAG utility classes or tokens to them.
- Metadata (question types, Required, tags, control codes, template versions) stays neutral:
  `secondary`/`outline` badges with no semantic or RAG tint.
- Tinted badges use the semantic or RAG colour as text on a low-opacity tint. Small tinted labels
  use the `*-text` tokens (`--primary-text`, `--success-text`, `--warning-text`, `--info-text`,
  `--destructive-text`, `--rag-*-text`) so the text clears AA contrast; bars, accents and solid
  fills use the base RAG/semantic tokens. Do not use `text-primary` for text on a primary tint or
  as a link colour; use `text-primary-text`. The default palette is hand-tuned for this treatment.
- The admin-chosen primary replaces primary buttons, focus rings, the active sidebar icon, the
  active sidebar ring, and primary-tinted labels/links through a derived `--primary-text` that
  clears AA on the worst-case light/dark surface. The default indigo tokens are hand-tuned for AA.
- Scores and progress must show a readable number or label next to the colour.

### RAG palette (fixed)

The four RAG colours are fixed semantic tokens. They are not branding controls.

| Context | Direction | Mapping |
| --- | --- | --- |
| Risk indicators, severity accents, risk bars | higher is worse | Critical red · High orange · Medium blue · Low green |
| Risk-level badges | higher is worse | Critical red · High orange · Medium blue · Low neutral |
| Score / compliance | higher is better | High green · Medium amber · Low red |
| Coverage freshness | higher is better | Assessed in window green · Stale amber · Never assessed red |
| Unscored | none | Grey |
| Workflow status, review progress, feedback | semantic, not RAG | Explicit matrix in §10 |

- Blue is the Medium risk level. It is not a score band.
- Risk-level badges use Low as neutral; the Low bar/accent uses green.
- Workflow statuses and review progress use the semantic tokens, never the RAG palette. Coverage
  freshness is a compliance/coverage indicator and does use RAG, with copy that frames it as
  freshness rather than vendor compliance.
- Score thresholds remain configurable in **Admin → Scoring**.
- Only **Primary** and **Secondary** colours remain configurable in Appearance.
- The fixed values live in `app/globals.css` for light and dark modes. `ThemeTokens` no longer
  injects RAG values.
- Existing stored RAG values are ignored; they are removed from the settings schema and the
  Appearance form.
- PDF reports map these CSS tokens through `lib/pdf/theme.ts` (`PDF_COLORS`) because
  `@react-pdf/renderer` cannot read CSS variables. Workflow status and feedback use the semantic
  `success`/`warning`/`info`/`destructive`/`primary` values, while scores, compliance, severity,
  risk, and coverage freshness use the fixed `rag*` values. PDF reports also register the bundled
  Noto font family for the request locale and set the document direction for RTL locales.

### Spacing, radius, and page width

- Card body padding is **24px**.
- Card headers use 24px horizontal padding and a tinted band where appropriate.
- Page sections use 16px internal gaps and 24px between major regions.
- Default radius is **10px** (`--radius: 0.625rem`). Admins may raise it to **16px** in Appearance.
- The page-header radius is fixed at **18px** (`rounded-header`).
- Page widths are the shared Constrained (72rem), Wide (96rem), and Full frames. Admin routes
  and the dashboard/portfolio are always Full regardless of the page-width setting. Do not add
  per-page `max-w-*` wrappers.
- Use logical spacing (`ms-*`, `me-*`, `ps-*`, `pe-*`) so RTL mirrors cleanly.

---

## 3. Layout composites

| Composite | File | Use |
| --- | --- | --- |
| `PageHeader` | `components/page-header.tsx` | The page’s only `h1`, icon tile, description, actions |
| `SectionCard` | `components/section-card.tsx` | Grouped content with an optional header, actions, or a custom `header` slot; accepts an `id` for anchors |
| `SettingsSection` | `components/settings-section.tsx` | Admin sections with the tinted head band and icon |
| `AdminHomeDirectory` | `components/admin-home-directory.tsx` | Searchable admin section directory grouped by `ADMIN_SECTION_GROUPS`, with per-section hints and tones |
| `GlobalCreateMenu` | `components/global-create-menu.tsx` | Header primary **Create** menu; actions come from `lib/create-menu-actions.ts`, filtered by permission and hidden when none apply |
| `FilterBar` / `FilterField` | `components/filter-bar.tsx`, `filter-field.tsx` | List filters, Apply/Clear, scope controls |
| `DataTableShell` | `components/data-table-shell.tsx` | Table card with a flush body and footer |
| `TableFrame` | `components/data-table-shell.tsx` | Bordered scrollable table frame; use `embedded` inside `SettingsSection` |
| `StatCard` / `ScoreStatCard` | `components/stat-card.tsx` | Summary value (numeric or string KPI), label, note, optional trend, and an optional `leading` slot (for example `ScoreRing`) that replaces the icon tile; omit `value` for a leading-only card with no value line. Missing/null values render the shared em-dash empty glyph (`EMPTY_VALUE`); `ScoreStatCard` renders RAG score values |
| `EmptyState` | `components/empty-state.tsx` | Empty lists and first-run states; required `icon` key (`vendors`, `assessments`, `templates`, `frameworks`, `findings`, `audit`, `email`, `badges`, `documents`, `subprocessors`, `sections`, `users`, `roles`, `webhooks`, `keys`, `calendar`); pass `action` to render the primary next step inside the empty state |
| `FormField` | `components/ui/form-field.tsx` | Label, control, helper text below the control, and inline error with `aria-describedby`/`aria-invalid` wiring; use render-prop children for `Select`/`Combobox` triggers |
| `Combobox` | `components/ui/combobox.tsx` | Searchable combobox with hidden input, accessible label via `FormField`, and `aria-describedby`/`aria-invalid` wiring |
| `RadioCard` | `components/ui/radio-card.tsx` | Generic string-valued radio card for settings/provider/layout choices; `aria-labelledby` names the radio from the title while `description`/`note` use `aria-describedby`; `selectedIndicator` picks the check icon or `Selected` badge (`selectedLabel`); `radioClassName="sr-only"` for card-only selection |
| `SecretStatusBadge` | `components/ui/secret-status-badge.tsx` | Configured / not-set pill for secret fields whose stored value is never returned; pass translated labels |
| `Link` | `components/ui/link.tsx` | Shared text-link primitive with focus ring and `default` / `muted` / `unstyled` variants |
| `MarkdownContent` | `components/markdown-content.tsx` | Safe markdown renderer with token-based headings, lists, tables, code, and `dir="auto"` |
| `RouteError` | `components/route-error.tsx` | Shared route error boundary body with title, description, and retry action; defaults to `h1`/`role="alert"`, with `headingLevel`/`liveAlert` overrides for embedded samples |
| `PageSkeleton` | `components/page-skeleton.tsx` | Decorative (`aria-hidden`) loading presets: `Title`, `Subtitle`, `Breadcrumbs`, `Header`, `Filters`, `Tabs`, `Cards`, `StatCards`, `Table`, `Form`, `FormCard`, `FieldGrid`, `Content` |
| `ProgressBar` / `StackedProgressBar` | `components/progress-bar.tsx` | Semantic/RAG progress tracks; always pair with a readable value or label |
| `InfoCallout` | `components/info-callout.tsx` | Definition, explanation, and warning callouts with semantic info/warning/neutral tones |
| `Pagination` | `components/pagination.tsx` | Page navigation; use `showRange` for “Showing X–Y of Z `itemLabel`” |
| `ConfirmDialog` | `components/confirm-dialog.tsx` | Destructive confirmation tied to a form id |
| `AssessmentStatusBadge` | `components/assessment-status-badge.tsx` | Semantic assessment status pill |
| `TemplateStatusBadge` | `components/template-status-badge.tsx` | Semantic draft/published/archived template status |
| `VendorTierBadge` | `components/vendor-tier-badge.tsx` | Fixed RAG risk-level badge (Low neutral) |
| `FindingBadges` | `components/finding-badges.tsx` | Severity (RAG) and finding status (semantic) badge pair |
| `ScoreBadge` / `ScoreRing` | `components/score-badge.tsx`, `components/score-ring.tsx` | Tinted RAG score pill (`tabular-nums`) for compact/table contexts and radial gauge for vendor cards; both pair colour with a readable percentage |
| `VendorRiskTrendChart` | `components/vendor-risk-trend-chart.tsx` | Compact residual score history line chart for the vendor risk profile band; pass configured `ragThresholds` via `thresholds` |

`StatCard` tones are semantic: `neutral` for generic totals, `accent` for the primary/current
status, `info` for under review, `warning` for awaiting vendor, `success` for completed, and
`danger` for attention. Icon tile tones are semantic context, not data bands; score and compliance
values themselves use RAG through `ScoreStatCard`/`ScoreBadge`.

### Page recipes

**List page**

`PageHeader` with actions → optional stat grid → `FilterBar` → `DataTableShell`.

Reference: `app/(internal)/assessments/page.tsx`, `app/(internal)/vendors/page.tsx`.

**Settings page**

`PageHeader` + two-column grid: `SettingsSection` per group in the main column, an optional sticky
aside (`lg:sticky lg:top-[calc(var(--app-header-height)+1rem)]`) with preview or quick-link
`SectionCard`s, and a full-width sticky save bar that shows the unsaved/clean status with Reset
and Save. Track the form baseline with `useDirtyForm` (`hooks/use-dirty-form.ts`) so server-refreshed
props and canonical action results clear dirty state without overwriting in-flight edits. Use
`FormField` for every control so labels, helper text below the field, and inline errors are wired
with `aria-describedby` and `aria-invalid`; validation also appears as a toast and controls stack
on mobile.

Reference: `app/(internal)/admin/general`, `app/(internal)/admin/appearance`. The Appearance
form adds a light/dark brand preview, contrast-check list, `RadioCard` page-width choices and a
header reset-to-defaults confirmation; Storage uses `RadioCard` provider choices and
`SecretStatusBadge` secret indicators. Other admin sections still use the single-column
`SettingsSection` form.

**Create/edit page**

`Breadcrumbs` + `PageHeader` + `SettingsSection` with the form.

Reference: `app/(internal)/assessments/new/page.tsx`,
`app/(internal)/vendors/[vendorId]/assessments/new/page.tsx`.

**Admin home**

`PageHeader` with gated actions → `AdminHomeDirectory` searchable `SectionCard` built from
`ADMIN_SECTION_GROUPS` (permission-filtered, with status hints) → two-column grid of
`SectionCard`s for the setup checklist, health summary, and recent activity. Every widget
is permission-gated; empty or unavailable widgets are omitted.

Reference: `app/(internal)/admin/page.tsx`, `components/admin-home-directory.tsx`.

**Empty state**

Use `EmptyState` with an optional `action` for the next step, rather than placing buttons in
a separate wrapper beside it. Use `compact` for card-level and admin lists. Definitions use
`InfoCallout` rather than ad hoc tinted paragraphs.

**Loading and error states**

Route loading files compose `PageSkeleton` presets instead of ad hoc skeleton layouts;
`Skeleton` and `PageSkeleton` are decorative and default to `aria-hidden="true"`. Route error
boundaries render `RouteError` with the route's localized title, description, and retry label so
every failure has the same structure and retry affordance.

**Slide-over editor**

Use a `Sheet` with `SheetContent className="w-full overflow-y-auto sm:max-w-md"` (or `sm:max-w-2xl`
for the permission matrix). `SheetHeader` must include `SheetTitle` and `SheetDescription`. The
form uses `className="flex flex-1 flex-col gap-4 px-4"` and `SheetFooter className="px-4"` or
`px-0`. Use `form="the-form-id"` on footer actions, and close the sheet when `state.ok` becomes
true.

Reference: `app/(internal)/admin/users-manager.tsx`,
`app/(internal)/admin/roles-manager.tsx`, `components/certifications-manager.tsx`.

---

## 4. Tables and list interactions

- Use `DataTableShell` and the shadcn `Table` primitives.
- Use `TableFrame` for a standalone table; pass `embedded` to `TableFrame` and `FilterBar` when they sit inside a `SettingsSection` so admin sections do not nest cards.
- Table headers are uppercase and use `tracking-label`.
- Sortable headers use `DataTableColumnHeader`; keep the URL `sort` parameter and the sort select
  in sync. Do not remove existing sorting when restyling a table.
- Keep the filter/pagination state in the URL. Preserve active filters in detail-page back links.
- For a paged server table that should not reload the page chrome, use `hooks/use-server-table.ts`
  with a permission-checked server loader and `Pagination`'s `onPageChange`. Route filter submits,
  column sorts, segmented scope switches and "clear" through the same `refresh` so nothing falls
  back to a document navigation, and derive detail-page `back=` links from the applied filters.
  Keep the URL in sync with `replaceState`; the hook discards stale responses, adopts a refreshed
  server result when no load is in flight, and exposes an error state that `useErrorToast`
  surfaces. The trade-off is deliberate: each in-place refresh replaces the current history
  entry, so browser Back leaves the list instead of replaying every filter change, while the
  current filter state stays shareable and survives reload.
- Exception: clearing a vendor-scoped assessment list (`/assessments?vendorId=...`) calls
  `router.push("/assessments")` instead of an in-place `refresh` so the server-rendered page
  subtitle ("Assessments for …") reverts to the general subtitle. It is still a client navigation
  (no document reload), and `e2e/assessments-in-place.spec.ts` asserts the subtitle swap.
- Page size uses `LIST_PAGE_SIZES` / `DEFAULT_LIST_PAGE_SIZE` from `lib/pagination.ts` (default
  10), with `serialiseListPageSize` deciding when the URL keeps the value. The assessments and
  vendors lists repeat Previous/Next in the filter bar's trailing area via `ListPager` so paging is
  reachable without scrolling; the footer `Pagination` remains. The trailing group wraps on narrow
  screens.
- Hide lower-priority columns on small screens; keep the table in an `overflow-x-auto` wrapper.
- Rows may be clickable for convenience, but the title link or pencil button must also work.
- Action menus use the ellipsis pattern: pencil for edit, then a dropdown for edit/duplicate/disable/
  delete as appropriate.
- Stop propagation on the menu trigger, menu content, and dialog content. For portal dialogs,
  guard the row click with `event.currentTarget.contains(event.target)` so clicking an overlay
  does not open the editor behind the dialog.
- Destructive actions use `ConfirmDialog` with a matching `formId`. Hidden inputs stay inside the
  form; do not put the form inside the dialog if the dialog unmounts on close.
- Progress cells pair `ProgressBar` with the percentage. Score cells use `ScoreBadge`; vendor
  cards use `ScoreRing` with the percentage centred inside the gauge. Status cells use
  `AssessmentStatusBadge` (or the equivalent semantic badge) and can wrap on narrow columns.
- Pagination copy: use the `showRange` prop on list pages to show “Showing X–Y of Z `itemLabel`”.
- Do not use RAG for row chrome; use semantic status colours.

---

## 5. Forms and feedback

- Every input has a visible `Label`; placeholders are hints, not labels.
- Use `aria-describedby` for helper/error text and `aria-invalid` for invalid fields.
- Server Actions that feed `useActionState` must not call `revalidatePath`; let
  `useActionFeedback` or `useFormToast` refresh and show feedback.
- Server Actions called outside `useActionState` may revalidate.
- Destructive forms need a confirmation tied to the form id.
- Loading buttons stay disabled while pending; do not show a second spinner pattern per page.
- Action buttons carry a leading icon when it clarifies the action: `Plus` for create/new,
  `Upload`/`Download` for import/export, `Send` for bulk send, `Save` for save, `Trash2` for
  delete, `Pencil` for edit, `SlidersHorizontal` for filters. Icons are decorative
  (`aria-hidden="true"`); keep the text label.
- Filter buttons use `variant="outline"` plus `SlidersHorizontal`.
- Use Sonner for success/error toasts. The shared toaster renders a larger, rounded, shadowed
  card with a semantic icon tint; success and error use a high-contrast inverse surface. Do not
  restyle individual toasts.
- Keep field layouts in 2-column grids on `sm+` and stack on mobile.

### Button icon vocabulary

| Action | Icon | Typical variant |
| --- | --- | --- |
| New / add | `Plus` | default |
| Compare | `Columns2` | outline |
| Export / download | `Download` | outline |
| Import / upload | `Upload` | outline |
| Bulk send | `Send` | outline |
| Filter | `SlidersHorizontal` | outline |
| Save | `Save` | default |
| Edit | `Pencil` | outline |
| Delete | `Trash2` | destructive / ghost destructive |
| Reopen | `RotateCcw` | outline |
| Download PDF | `FileDown` | outline |
| External link | `ExternalLink` | outline |

The live `/style-guide` page shows these combinations under **Components → Buttons** and
**Overlays and feedback**.

---

## 6. RBAC

- Use `requirePermission()` on every Server Action, route handler, and page.
- Reads may use `:view`; writes use the specific write/manage key.
- Hide controls the user cannot use. Do not render a disabled control that implies access.
- Capture the user from the guard and pass only booleans/strings to child client components.
- Sanitize tabs, routes, and scope params against allowed values.
- When hiding a control empties a container, hide the container and update the empty-state copy.
- Test allowed and denied paths, including default-role coverage.

---

## 7. Status vocabulary

| Stored value | Display label | Colour | Meaning |
| --- | --- | --- | --- |
| `DRAFT` | Draft | muted | Created but not sent |
| `SENT` | Awaiting vendor | warning | Sent; the vendor has not started |
| `IN_PROGRESS` | In progress | primary | The vendor is completing the questionnaire |
| `SUBMITTED` | Submitted | info | The vendor submitted; internal review has not finalised |
| `UNDER_REVIEW` | Under review | info | Review and finalisation are in progress |
| `COMPLETED` | Completed | success | Finalised |

Overdue is an attention state shown with the destructive token on rows/links, not a stored
status. List progress bars follow the same status colours (`SENT` warning, `IN_PROGRESS` primary,
`SUBMITTED`/`UNDER_REVIEW` info, `COMPLETED` success, `DRAFT` muted).

Review answer statuses use the same semantic family: Approved `success`, Clarification requested
`info`, Pending `warning`, Unanswered / N/A `muted`. The review progress bar and legend use these
same semantic tokens, never the RAG palette.

Assessment overview cards are global:

- In progress — `IN_PROGRESS`; note the distinct vendor count.
- Awaiting vendor — `SENT`; note the oldest sent age.
- Under review — `SUBMITTED` + `UNDER_REVIEW`; note clarification follow-ups.
- Completed — `COMPLETED` within the last 12 months.

`DRAFT` appears in the table but has no card. The Mine scope filters on `reviewerId` and is
resolved from the current user on the server. The cards remain global.

Progress is questionnaire completion: answered visible questions ÷ total visible questions,
using the same conditional-visibility and answered rules as the portal. N/A counts as answered;
empty values do not.

---

## 8. Accessibility and internationalisation

- Every icon-only button needs an `aria-label`; decorative icons use `aria-hidden="true"`.
- Loading skeletons (`Skeleton`, `PageSkeleton`) are decorative placeholders with
  `aria-hidden="true"`; do not place meaningful content inside them.
- Focus is always visible through the ring token. Inline links use the shared `Link` primitive
  or the base anchor focus ring; link-styled buttons use `Button` (which excludes itself from
  the base anchor ring to avoid a double outline). Test keyboard traversal on dialogs, sheets,
  menus, selects, and tables.
- Public routes and the style guide expose `id="main-content"` so the skip link lands on the
  page content; internal pages get it from `PageMain`.
- Do not rely on colour alone for status, progress, or scores.
- Tinted badges use the semantic or RAG colour as text on a low-opacity tint. Check a custom
  primary against its tint; the default palette is tuned for this treatment.
- Use `text-end`, `ms-*`, `me-*`, `ps-*`, `pe-*`. Use `dir="auto"` for user-authored names and
  descriptions that may be in another language.
- Locale is cookie-based (`NEXT_LOCALE`); there are no `/[locale]/` routes. Server components use
  `getTranslations`; client components use `useTranslations`. Name the translator `translations`.
- `/style-guide` is an English-only developer showcase and is excluded from catalog localization;
  all production surfaces follow these translation rules.
- Every catalog key must exist in all 12 locale files. ICU plurals and formatted dates are
  required; do not concatenate translated sentences.
- Arabic sets `dir="rtl"` at the root, in PDFs, and in outbound HTML email. Test at least one RTL
  screen when changing a shared layout.

---

## 9. Responsive rules

- Verify at 390px, 768px, 1024px, 1280px, and 1440px.
- The page must not overflow horizontally. Wide tables scroll inside their own wrapper.
- Hide lower-priority table columns on small screens rather than squeezing them.
- Page-header actions wrap below the heading on narrow screens.
- Stat cards stack in one column on mobile, two columns at `sm`, and four at `xl` where used.
- Long status labels wrap inside their cell; do not let them collide with adjacent columns.
- Use `min-w-0` and `truncate` deliberately for user-authored text.

---

## 10. Colour roles and RAG palette rules

Three colour families, one job each. Do not borrow a colour across families.

### RAG (fixed, data only)

- Risk indicators, severity accents, and risk bars: **Critical red, High orange, Medium blue, Low
  green**.
- Risk-level badges: **Critical red, High orange, Medium blue, Low neutral** (the Low bar stays
  green).
- Score and compliance: **high green, medium amber, low red**.
- Coverage freshness (assessment coverage): assessed in the window green, stale amber, never
  assessed red. Keep the card copy explicitly about freshness/coverage so green is not read as a
  vendor's compliance score.
- Unscored: grey.
- Always pair the colour with a readable number or label.
- RAG never styles workflow status, workflow progress, buttons, navigation, or generic feedback.

### Semantic workflow, feedback, and actions

- Assessment statuses: Draft `muted`; Awaiting vendor `warning`; In progress `primary`;
  Submitted `info`; Under review `info`; Completed `success`; overdue `destructive`.
- Template statuses: Draft `muted`; Published `success`; Archived `muted`.
- Review answer statuses: Approved `success`; Clarification requested `info`; Pending `warning`;
  Unanswered / N/A `muted`. Review progress bars and legends use the same tokens.
- Findings: Open `muted`; Remediated `success`; Risk accepted `muted`. Summary KPI/stat
  counts for open findings may use the semantic `warning` attention tone; individual finding
  status badges follow the status matrix above (Open `muted`, Remediated `success`, Risk
  accepted `muted`).
- Feedback and actions: success/error toasts, warnings, destructive delete controls, and info
  callouts use the semantic tokens only.
- Tinted status/feedback badges use the semantic token at 10% opacity with `*-text` for text.

### Metadata

- Non-status labels (question types, Required, tags, control codes, template versions, role types
  and permission coverage, comment visibility) stay neutral `secondary`/`outline` badges. Do not
  tint them for decoration.

### Governance

- Only Primary and Secondary are configurable. RAG is a semantic risk signal, not a branding
  choice.
- The score thresholds remain configurable in Scoring; the four colours do not.
- When changing a risk or score indicator, use the RAG tokens rather than introducing a new
  colour or reusing the primary accent.
- The mockups and `/style-guide` follow this section. If a mockup or page disagrees with this
  matrix, update it to match rather than inventing another colour.

---

## 11. Review checklist

Before handing back a UI change:

- [ ] Uses tokens; no raw hex or arbitrary spacing/radius.
- [ ] Each colour stays in its family: RAG for data, semantic for workflow/feedback, neutral for
      metadata; workflow never uses `rag-*` classes.
- [ ] Uses the shared composites; no rebuilt page header/card/table.
- [ ] Card padding is 24px; radius follows the current setting; page width is unchanged.
- [ ] Typography matches the scale; Poppins/Geist roles are correct.
- [ ] Light and dark modes both read correctly.
- [ ] 390/768/1440 checked; no page-level horizontal overflow.
- [ ] Table sorting, filters, pagination, row links, and empty states still work.
- [ ] RBAC gates are enforced server-side and the controls are hidden in the UI.
- [ ] All new production strings exist in all 12 catalogs; ICU plural/date formatting is used
      (`/style-guide` is the English-only developer showcase exception).
- [ ] RTL and logical properties checked for shared layouts.
- [ ] Focus, labels, dialog behaviour, and contrast checked.
- [ ] `npm run typecheck`, `npm run lint`, relevant tests, and `npm run build` pass.
- [ ] `STYLEGUIDE.md` and `/style-guide` updated if a token/component/pattern changed.

---

## 12. Canonical examples

| Pattern | Reference |
| --- | --- |
| List page with stats, scope, filters, table | `app/(internal)/assessments/page.tsx` |
| Sortable table with progress/status/score | `app/(internal)/assessments/assessments-table.tsx` |
| Staff table with avatars and action menu | `app/(internal)/admin/users-manager.tsx` |
| Roles table with locked/system/custom states | `app/(internal)/admin/roles-manager.tsx` |
| Slide-over editor | `app/(internal)/admin/roles-manager.tsx`, `components/certifications-manager.tsx` |
| Destructive confirmation | `components/confirm-dialog.tsx` |
| Vendor cards with score ring | `app/(internal)/vendors/vendors-list.tsx`, `components/score-ring.tsx` |
| Vendor detail overview with KPI strip, risk trend and Responsibilities tab | `app/(internal)/vendors/[vendorId]/page.tsx`, `components/vendor-risk-trend-chart.tsx` |
| CSV export | `components/assessment-export-button.tsx`, `components/vendor-export-button.tsx` |
| New assessment with vendor selector | `app/(internal)/assessments/new/page.tsx` |
| Brand/appearance tokens | `app/globals.css`, `lib/theme-tokens.tsx` |
| Admin settings sections | `app/(internal)/admin/general`, `app/(internal)/admin/appearance` |

---

## 13. Governance

- The live page is `/style-guide`; the review reference is this file. The live page is an
  English-only developer showcase; it may frame examples with raw `Card` primitives while
  production pages use the shared composites.
- Do not generate screenshots for this guide. The user manages site images separately.
- `UIRevamp.md` is the historical plan for the initial visual pass, not the current reference.
- When a decision in this guide changes, update the live page, this file, and the relevant tests in
  the same batch.
