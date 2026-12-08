# UI Revamp - TREK-inspired visual system

Status: ready for execution after the decisions in section 12 are confirmed
Scope: presentation layer only
Estimated effort: 15-20 developer days (one developer, excluding review wait time), split into three sign-off milestones
Reference: `mockups/` root pages and `mockups/pages/` source fragments
First pilot pages: dashboard, vendors, risk register, vendor detail, admin general, admin users, admin appearance

The mockups are visual reference only. Do not import them, copy their HTML into the app, or ship
them. The app implementation is React + Tailwind + shadcn primitives.

---

## 0. How to use this document

This document is the single source of truth for the visual revamp. Work in the batches below, in order.
Do not start a batch until the previous batch has been reviewed and signed off (see `AGENTS.md`,
"Workflow").

Each batch lists:

- Goal
- Files to change
- Exact changes
- Acceptance criteria
- Verification commands

Anything in "Non-goals" is out of scope for this revamp. If a change needs a new database query,
schema field, API endpoint, permission, or translated string, stop and raise it before building it.

---

## 1. Objective

Make the internal application feel like the polished mockups while preserving every existing flow,
permission, URL, translation, and server action.

The target look:

- Indigo accent (`#4f46e5` light, `#6366f1` dark) as the default; the admin-chosen Primary colour replaces it everywhere, including focus glows and the active sidebar icon/ring
- Slate-neutral surfaces and hairline borders
- Existing 10px radius default preserved; admins can raise it to 12px in Appearance for the fuller mockup look. The page-header radius is a fixed 18px token.
- Poppins for UI text, Geist for labels, metadata, table headers, and numbers
- Tinted page-header bar with a white icon tile
- Sidebar items with a soft icon tile; active item is a white card with shadow and accent icon
- Structured cards with tinted head bands, eyebrow labels, and clear hint text
- Uppercase table headers and clearer progress/score cells, without reducing current text sizes

Success criteria:

1. Light and dark themes both read as the mockups at 1440px and 390px.
2. No functional change: routes, server actions, RBAC hiding, translations, and API behavior are identical.
3. No hardcoded colours. The existing font-size scale is preserved; only the new tracking and page-header radius tokens are added to the type/radius scale. Other radii continue to derive from `--radius`.
4. `npm run precheck` passes after every batch (or the equivalent LF/end-of-line-auto check locally on Windows).
5. Existing Playwright specs still pass, with only the visual expectations noted in this document updated.
6. The 12 locale catalogs stay key-identical; every new label is added to all of them or not added at all.
7. The saved Primary colour drives primary buttons, input/control focus glows, the active sidebar icon tile, and the active sidebar row ring in both light and dark themes; dark mode keeps the hue and lightens it only for contrast.

---

## 2. Non-goals

Do not implement these as part of this revamp:

| Item | Why |
| --- | --- |
| Stat strips on Vendors or Assessments | Needs new aggregate queries and tests; not required for the look |
| Risk matrix on the risk register | Findings have no likelihood/impact fields; needs a product/schema decision |
| New-vendor sheet instead of `/vendors/new` | Changes a working flow; the mockup sheet is illustrative |
| Invite-user sheet instead of the existing user manager | Changes a working flow |
| "Where this appears" / "Current instance" cards | Invented content; would require copy in 12 locales |
| Public Trust Center and vendor portal redesign | Tokens will carry over; structural work is out of scope |
| PDFs and emails | Separate rendering systems; do not restyle here |
| Brand-colour derivation in dark mode | Existing limitation in `lib/theme-tokens.tsx`; do not change silently |
| New charts or dashboard metrics | Existing data only; restyle `components/dashboard-charts.tsx` |
| Full dark-mode brand derivation beyond the primary accent | Apply the saved primary to buttons, focus rings, sidebar icon tiles and active-row rings; deeper surface derivations remain out of scope |

Do not edit `prisma/`, `messages/*.json` (unless a new label is explicitly approved), or any
`lib/actions/` / `lib/db/` file. The radius settings and their server actions are unchanged by this revamp.

---

## 3. Current state

Facts measured in the repository:

| Area | Current state |
| --- | --- |
| Framework | Next.js 16 App Router, React 19, TypeScript strict |
| Styling | Tailwind CSS v4, shadcn/ui (`new-york`, neutral base), CSS variables in `app/globals.css` |
| Fonts | Geist Sans + Geist Mono via `next/font/google` in `app/layout.tsx` |
| Radius | `--radius: 0.625rem` (10px); scale is `radius +/- 4px` |
| Primitives | 27 files in `components/ui` |
| Composites | 58 files in `components` |
| Internal pages | 49 pages under `app/(internal)` |
| Card usage | 54 files import `Card` |
| Button usage | 97 files import `Button` |
| Page headers | 64 files repeat `text-2xl font-semibold tracking-tight` |
| Appearance overrides | `lib/theme-tokens.tsx` injects primary, secondary, RAG, and radius from DB settings |
| Dark mode | Class-based (`next-themes`), tokens in `:root` / `.dark` |
| i18n | Cookie locale, 12 catalogs, key parity test |
| RTL | Arabic sets `dir="rtl"` at the root; components must use logical properties |
| Sidebar | shadcn `Sidebar` + `components/app-sidebar.tsx`; active state uses `--sidebar-accent` |
| Existing composites | `StatCard`, `ScoreStatCard`, `ProgressBar`, `EmptyState`, `ScoreBadge`, `AssessmentStatusBadge`, `Pagination`, `ViewToggle`, `DashboardCharts`, `VendorTimeline`, `AssessmentTimeline` |

### Current page-frame contract

The `v1.8.0` baseline already has Constrained (`72rem`), Wide (`96rem`) and Full page widths, with dense routes using at least Wide when Constrained. Vendor, assessment, template and framework detail/edit/create/import pages also share the same entity frame.

This revamp must preserve that behavior:

- Do not add new per-page `max-w-*` wrappers around the main content.
- Do not change `PageMain`'s width resolution as part of the visual revamp.
- `PageHeader` sits inside the existing frame; it must not become a second page-width container.

### Existing UI contracts that must not break

These are encoded in Playwright or documentation:

- Dashboard `<h1>` is "Vendor risk overview"; the "New vendor" link wraps below the heading at 375px.
- `#main-content` keeps the appearance page-width classes (`max-w-[96rem]` for wide).
- Assessments and vendor tables keep a `div.overflow-x-auto` ancestor so mobile tables scroll.
- Vendor list keeps "Row view" / "Card view" button names.
- Theme toggle keeps the accessible name "Toggle theme".
- Vendor detail keeps its URL tabs (`?tab=overview|compliance|findings|assessments`).
- `regression-visual.spec.ts` restores border radius by filling the input with `10`; keep that value, because the default radius is unchanged.
- `e2e/screenshots.spec.ts` regenerates `docs/screenshots/*.png`; run it locally after the final batch.
- RBAC behavior is unchanged: controls are hidden, never disabled.

---

## 4. Target design system

### 4.1 Color tokens

Replace the core token values in `app/globals.css`. Keep the token names. Keep `--rag-*` and
`--success` / `--warning` as they are unless a contrast check shows a failure.

Light (`:root`):

| Token | Value |
| --- | --- |
| `--background` | `#ffffff` |
| `--foreground` | `#111827` |
| `--card` | `#ffffff` |
| `--card-foreground` | `#111827` |
| `--popover` | `#ffffff` |
| `--popover-foreground` | `#111827` |
| `--primary` | `#4f46e5` |
| `--primary-foreground` | `#ffffff` |
| `--secondary` | `#f1f5f9` |
| `--secondary-foreground` | `#374151` |
| `--muted` | `#f1f5f9` |
| `--muted-foreground` | `#6b7280` |
| `--accent` | `#f1f5f9` |
| `--accent-foreground` | `#111827` |
| `--destructive` | keep current |
| `--border` | `#e5e7eb` |
| `--input` | `#e5e7eb` |
| `--ring` | `#4f46e5` |
| `--chart-1` | `#4f46e5` |
| `--chart-2` | `#16a34a` |
| `--chart-3` | `#d97706` |
| `--chart-4` | `#2563eb` |
| `--chart-5` | `#7c3aed` |
| `--sidebar` | `#f8fafc` |
| `--sidebar-foreground` | `#111827` |
| `--sidebar-primary` | `#4f46e5` |
| `--sidebar-primary-foreground` | `#ffffff` |
| `--sidebar-accent` | `#ffffff` |
| `--sidebar-accent-foreground` | `#111827` |
| `--sidebar-border` | `#e5e7eb` |
| `--sidebar-ring` | `#4f46e5` |
| `--radius` | keep the current `0.625rem` (10px); admins can choose 12px in Appearance |

Dark (`.dark`):

| Token | Value |
| --- | --- |
| `--background` | `#121215` |
| `--foreground` | `#f4f4f5` |
| `--card` | `#131316` |
| `--card-foreground` | `#f4f4f5` |
| `--popover` | `#1c1c21` |
| `--popover-foreground` | `#f4f4f5` |
| `--primary` | `#6366f1` |
| `--primary-foreground` | `#ffffff` |
| `--secondary` | `#1c1c21` |
| `--secondary-foreground` | `#d4d4d8` |
| `--muted` | `#1c1c21` |
| `--muted-foreground` | `#a1a1aa` |
| `--accent` | `#1c1c21` |
| `--accent-foreground` | `#f4f4f5` |
| `--destructive` | keep current |
| `--border` | `#27272a` |
| `--input` | `#27272a` |
| `--ring` | `#6366f1` |
| `--chart-1` | `#818cf8` |
| `--chart-2` | `#4ade80` |
| `--chart-3` | `#fbbf24` |
| `--chart-4` | `#60a5fa` |
| `--chart-5` | `#a78bfa` |
| `--sidebar` | `#1a1a1e` |
| `--sidebar-foreground` | `#f4f4f5` |
| `--sidebar-primary` | `#6366f1` |
| `--sidebar-primary-foreground` | `#ffffff` |
| `--sidebar-accent` | `#131316` |
| `--sidebar-accent-foreground` | `#f4f4f5` |
| `--sidebar-border` | `rgba(255, 255, 255, 0.07)` |
| `--sidebar-ring` | `#6366f1` |
| `--radius` | keep the current `0.625rem` (10px); admins can choose 12px in Appearance |

Hex values are valid CSS. The existing file uses `oklch`; converting these values to `oklch` is
acceptable but not required. Do not mix hardcoded colours into components.

### 4.1.1 Brand accent propagation

The appearance setting **Primary colour** (`primaryHex`) is the single source of truth for the brand accent. It must drive:

- the primary button background and `--primary-foreground`
- `--ring`, so input, select, textarea and button focus glows use the saved colour
- `--sidebar-primary` and the active sidebar icon tile
- the active sidebar row ring/highlight
- active/selected states that currently use `--primary` or `--ring`

`ThemeTokens` already writes `--primary`, `--ring` and `--sidebar-primary` from `primaryHex`, but currently scopes the custom primary to light mode. Change it to apply the brand accent in both themes:

- light theme: use `primaryHex` exactly.
- dark theme: use `primaryHex` exactly when `relativeLuminance(primaryHex) >= 0.14` (about 3:1 against the dark `--card` surface, and higher against `--background`).
- below that threshold, lighten the **same hue** in OKLCH just until luminance reaches `0.14`. Do not desaturate to grey, do not switch hue, and do not fall back to indigo.
- write the chosen value to `--primary`, `--ring`, `--sidebar-primary` and `--sidebar-primary-foreground`; run `foregroundFor()` on the chosen value for button/icon text.
- emit separate `:root:not(.dark)` and `.dark` blocks so each theme gets its own value.
- the neutral sidebar row background stays `--sidebar-accent`; only the icon tile and active ring use the brand accent.

Add a pure `accentForDarkBackground(hex)` helper in `lib/theme-tokens.tsx` for the derivation and extend `lib/theme-tokens.test.ts`:

- an accent already at or above `0.14` is returned unchanged.
- `#1e3a8a` (dark blue) returns a lighter shade of the same hue with luminance `>= 0.14`.
- the derived value is neither grey nor the default indigo.
- `foregroundFor(derived)` returns readable button text.

Verification: set a distinctive primary (for example `#e11d48`), then confirm in both light and dark mode that the Save button, input focus glow, active sidebar icon tile, and active sidebar row ring all use that colour. Repeat with a dark primary (for example `#1e3a8a`) and confirm dark mode uses a legible lightened version of the same blue, not indigo.

No new surface tokens are needed. Use existing utilities:

- Tinted page header: `bg-muted/70`
- Tinted card head band: `bg-muted/60`
- Secondary surface: `bg-muted`
- Hairline borders: `border-border/60`
- Faint metadata: `text-muted-foreground`. Do not use opacity below 100% for text smaller than 12px; it fails contrast.

If a component needs a colour that is not in the token set, add a token in both themes and map it in
`@theme inline`; do not use an arbitrary hex in the component.

### 4.2 Typography

`app/layout.tsx`:

1. Keep Geist Sans but rename its CSS variable to `--font-geist`.
2. Keep Geist Mono as `--font-mono`.
3. Add Poppins via `next/font/google`:
   - `variable: "--font-sans"`
   - `weight: ["400", "500", "600", "700"]`
   - `subsets: ["latin", "devanagari"]`
   - `display: "swap"`
4. Add all three variable classes to `<html>`.
5. Do not bundle CJK or Arabic font families in this revamp. Poppins has no glyphs for those
   scripts, so the browser falls back to the system font. Verify Arabic, Japanese, Korean, and
   Simplified Chinese in Batch 6. If the fallback is unacceptable, raise it as a follow-up phase.

`app/globals.css`, inside `@theme inline`, add:

```css
--font-subtext: var(--font-geist);
--tracking-label: 0.07em;
--radius-header: 1.125rem; /* 18px */
```

Do **not** add smaller text-size tokens or shrink the current type scale. The mockup is deliberately small, but the application's current font sizes are part of its readability and should stay. Visual structure comes from chrome, borders, and grouping, not smaller text or tighter padding.

The current `--radius` value stays at `0.625rem`; do not change the settings default or add a migration. The only new radius is the fixed page-header token.

Usage:

- `font-sans` (Poppins) for headings, body, forms, buttons.
- `font-subtext` (Geist) for uppercase labels, table headers, metadata, numbers, and captions.
- Keep the current size scale: body/table text `text-sm` (14px), captions and pills `text-xs` (12px), section titles `text-base` (16px), page titles and stat values `text-2xl` (24px).
- Uppercase labels use `tracking-label`; do not reduce their font size.
- Page titles in `PageHeader` remain `text-2xl` (24px), not `text-xl`.
- Do not change the mobile input size below 16px (`text-base` on mobile is intentional to stop iOS zoom).
- `next/font/google` fetches Poppins at build time, so Docker/CI builds need network access. For Arabic and CJK the browser falls back to the system UI font; add `system-ui` as the final fallback and verify those locales in Batch 6. If the Devanagari subset makes the initial page weight unacceptable, resolve it as a separate Hindi-font decision rather than silently dropping Hindi coverage.

### 4.3 Radius, spacing, borders, shadows

Radius derives from the existing `--radius` value. Do not change the default or write a migration. The values below show the current 10px default and the optional 12px Appearance setting:

| Utility | At 10px default | At 12px setting | Use |
| --- | --- | --- | --- |
| `rounded-sm` | 6px | 8px | Small chips |
| `rounded-md` | 8px | 10px | Buttons, inputs, selects |
| `rounded-lg` | 10px | 12px | Menus, tiles |
| `rounded-xl` | 14px | 16px | Cards, dialogs, sheets |
| `rounded-header` | 18px | 18px | Page header bar (fixed token) |

Spacing:

- Card: keep the current `gap-6 py-6` and `px-6` padding. Do not reduce existing spacing; the visual
  change comes from tinted headers, borders, and grouping.
- Section head: `px-6 py-4`.
- Page header bar: `p-3`, icon tile `size-10`, gap `12px`.
- Table: header `h-10 px-4`, cell `px-4 py-3`, row divider `border-border/60`.
- Stat tile: `p-5`, icon tile `size-8`, gap `12px`.

Borders and shadows:

- Cards and stat tiles: `border border-border/60 bg-card shadow-sm`.
- Table wrapper: `rounded-xl border bg-card shadow-sm`.
- No custom shadow tokens. `shadow-sm` is close to the mockup and already theme-aware.
- Hover on cards: `hover:shadow-md` only for clickable cards.

### 4.4 Sidebar

Files: `components/ui/sidebar.tsx`, `components/app-sidebar.tsx`.

Token changes already give the sidebar the right surface. Then:

1. `SidebarGroupLabel`:
   - keep `h-8 text-xs` and the existing horizontal padding; change only weight/treatment:
     `font-subtext font-semibold uppercase tracking-label`
   - `text-muted-foreground` (replace `text-sidebar-foreground/70`)
2. `SidebarMenuButton` default variant:
   - `h-9 gap-2.5 rounded-lg px-1.5`
   - add `data-[active=true]:shadow-sm data-[active=true]:ring-1 data-[active=true]:ring-primary/25`
   - keep `data-[active=true]:bg-sidebar-accent data-[active=true]:font-semibold`
3. `components/app-sidebar.tsx`:
   - Extract a local `NavIcon` helper that renders:
     - active: `bg-primary text-primary-foreground`
     - inactive: `bg-muted text-muted-foreground`
     - wrapper: `grid size-7 shrink-0 place-items-center rounded-lg transition-colors`
     - icon: `size-3.5`
   - Replace every raw `<item.icon />`, `<LayoutDashboard />`, `<ShieldEllipsis />`, `<Settings />`,
     and `<Icon />` in the workspace and admin nav loops with `<NavIcon icon={...} active={...} />`.
   - Keep `SidebarMenuButton asChild` and `isActive` behavior.
4. Test collapsed mode (`group-data-[collapsible=icon]`): the icon tile stays centered and the label
   disappears. Test RTL: icon/text order flips automatically because the row is already logical.
5. Do not change the sidebar width or the cookie behavior.

Acceptance: active item is a white (light) / dark-card (dark) row with a subtle brand-coloured ring and shadow, and the icon sits in a 28px brand-accent tile. Both follow the saved Primary colour.

### 4.5 Primitive changes

All changes are in `components/ui/` unless stated.

| File | Change |
| --- | --- |
| `card.tsx` | Keep the current `gap-6 py-6` and `px-6` padding; `CardTitle` add `leading-tight` |
| `button.tsx` | No size change; radius comes from `--radius`; keep icon sizing; ensure focus ring uses `--ring` |
| `badge.tsx` | `h-5 px-2 text-xs font-semibold leading-none`; keep `rounded-full` |
| `input.tsx` | Keep `h-9` and mobile `text-base`; use `bg-background` (not transparent); focus ring stays |
| `select.tsx` | Trigger uses `bg-background`; keep `h-9`; radius follows token |
| `textarea.tsx` | Same background/focus treatment; keep min height |
| `table.tsx` | `TableHead`: `h-10 px-4 text-sm font-semibold uppercase tracking-label text-muted-foreground bg-muted/50`; `TableCell`: `px-4 py-3`; `TableRow`: `hover:bg-muted/40`; keep `whitespace-nowrap` |
| `tabs.tsx` | Keep the existing pill list; active trigger: `bg-card shadow-sm font-semibold`; inactive: `text-muted-foreground`; keep the current `text-sm` trigger size |
| `dialog.tsx` | `rounded-xl`; keep the current `p-6` header/footer padding and `text-lg` title size |
| `sheet.tsx` | `rounded-s-xl` on the panel edge (logical); keep the current header/footer padding and title size |
| `dropdown-menu.tsx` | `rounded-lg`; item `px-2.5 py-1.5 text-sm` |
| `skeleton.tsx` | `rounded-lg` default |
| `pagination.tsx` | `text-xs`; keep existing accessible names and link behavior |
| `view-toggle.tsx` | Wrap in `rounded-lg bg-muted p-1`; active button `bg-card shadow-sm`; keep aria-pressed |
| `progress-bar.tsx` | Keep the current `h-2 bg-muted` track; add optional `tone?: "accent" \| "success" \| "warning" \| "danger"`; keep `value` clamped |
| `score-badge.tsx` | Keep RAG colours; `rounded-full border px-2 py-0.5 text-xs font-semibold` |
| `assessment-status-badge.tsx` | `rounded-full px-2 py-0.5 text-xs font-semibold`; keep the status style map |
| `data-table-column-header.tsx` | Match the new table header typography; keep sorting semantics |

Do not rewrite these primitives into new libraries. Keep shadcn structure, `data-slot` attributes, and
keyboard behavior.

---

## 5. Shared composites to build

Create these in `components/` (not `components/ui/`). They are presentation-only and server-safe
unless noted. Extend existing components where they already exist.

### 5.1 `components/page-header.tsx`

```tsx
type PageHeaderProps = {
  icon?: LucideIcon;
  title: ReactNode;
  description?: ReactNode;
  meta?: ReactNode;
  actions?: ReactNode;
};
```

Markup contract:

- `div` with `flex flex-wrap items-center gap-3 rounded-header bg-muted/70 p-3`
- icon tile: `grid size-10 shrink-0 place-items-center rounded-xl bg-card text-muted-foreground shadow-sm`
- copy block: `min-w-0 flex-1 basis-60`
- `h1`: `text-2xl font-semibold tracking-tight` (preserve the current page-title size)
- description: `mt-0.5 text-sm text-muted-foreground`
- actions: `ms-auto flex flex-wrap items-center gap-2` (logical margin for RTL)

Rules:

- Always render the page title as the only `h1`.
- Do not add a back link inside this component; keep the existing `Breadcrumbs` where it exists.
- Keep `flex-wrap` so the action row wraps below the title on narrow screens; the dashboard test depends on it.
- `PageHeader` is server-safe, so `icon?: LucideIcon` is valid there. If it is ever used inside a `"use client"` component, change the prop to `ReactNode` and pass an element instead.

### 5.2 Extend `components/stat-card.tsx`

Keep the existing client component and count-up animation. Add optional props:

```tsx
type StatCardProps = {
  label: string;
  value: number;
  suffix?: string;
  format?: "number" | "percent";
  trend?: "up" | "down" | "stable";
  sparklineData?: number[];
  icon?: ReactNode;
  tone?: "neutral" | "accent" | "success" | "warning" | "danger";
  note?: string;
};
```

`StatCard` is a client component. Do **not** pass a Lucide component reference (`icon={Building2}`) from a server page; component functions are not serializable across the server/client boundary. Pass a React element instead: `icon={<Building2 className="size-4" />}`. The same rule applies to any icon prop on a `"use client"` component.

Markup contract:

- Wrapper: `flex items-start gap-3 rounded-xl border border-border/60 bg-card p-5 shadow-sm`
- Icon tile (when `icon` is set): `grid size-8 shrink-0 place-items-center rounded-lg`
  with tone classes from a small map (`bg-muted`, `bg-primary/10 text-primary`, `bg-success/10`,
  `bg-warning/10`, `bg-destructive/10`).
- Value: `font-subtext text-2xl font-bold tabular-nums leading-tight`
- Label: `font-subtext text-xs font-bold uppercase tracking-label text-muted-foreground`
- Note/trend: `text-xs text-muted-foreground`
- Keep the sparkline when provided.

Update `ScoreStatCard` to the same shell and keep its RAG colour logic.

Adoption in Batch 4:

- Dashboard: Vendors (`icon={<Building2 className="size-4" />}`), Average score (`icon={<Gauge className="size-4" />}`), Open findings (`icon={<AlertTriangle className="size-4" />}`), Needs attention (`icon={<ShieldAlert className="size-4" />}`). Do not change values or labels.
- Risk register: Open (`icon={<AlertTriangle className="size-4" />}`), Critical open (`icon={<ShieldAlert className="size-4" />}`), Remediated (`icon={<CircleCheck className="size-4" />}`), Risk accepted (`icon={<ShieldCheck className="size-4" />}`).
- Vendor detail: keep `ScoreStatCard`; add icons only if a matching label already exists.

### 5.3 `components/section-card.tsx`

```tsx
type SectionCardProps = {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  flush?: boolean;
  children: ReactNode;
  className?: string;
};
```

Markup contract:

- `section` with `overflow-hidden rounded-xl border border-border/60 bg-card shadow-sm`
- head: `flex items-start gap-3 border-b border-border/60 px-6 py-4`
- title: `text-base font-semibold`
- description: `mt-0.5 text-sm text-muted-foreground`
- actions: `flex shrink-0 items-center gap-2`
- body: `p-6` or no padding when `flush` is true

Use for dashboard cards, vendor detail cards, and list pages. Replace ad-hoc `Card` + `CardHeader` +
`CardContent` only where it improves the composition; do not force every Card through it.

### 5.4 `components/settings-section.tsx`

```tsx
type SettingsSectionProps = {
  icon: LucideIcon;
  title: ReactNode;
  description?: ReactNode;
  flush?: boolean;
  children: ReactNode;
};
```

Markup contract:

- `section` with the same shell as `SectionCard`
- head band: `bg-muted/60 px-6 py-4`
- icon tile: `grid size-8 place-items-center rounded-lg border border-border/60 bg-card text-muted-foreground shadow-sm`
- title: `text-base font-semibold`
- description: `text-sm text-muted-foreground`
- body: `p-6` with `gap-4`

Use on admin pages. Do not build a second settings pattern. This component is server-safe; if it is ever used inside a client component, change `icon` to `ReactNode` and pass an element.

### 5.5 `components/filter-bar.tsx`

```tsx
type FilterBarProps = {
  children: ReactNode;
  trailing?: ReactNode;
} & React.ComponentProps<"form">;
```

Markup contract:

- Renders a `<form>` with `flex flex-wrap items-end gap-3 rounded-xl border border-border/60 bg-card p-4 shadow-sm`
- `children` are the filter fields
- `trailing` is pushed with `ms-auto` (view toggle, clear button, export)
- Keep native form submission and `AutoSubmitSelect` behavior unchanged

Add `components/filter-field.tsx`:

```tsx
type FilterFieldProps = {
  label: string;
  htmlFor?: string;
  className?: string;
  children: ReactNode;
};
```

- `label`: `font-subtext text-sm font-medium text-muted-foreground` (preserve the current form-label size; do not uppercase-shrink it)
- wrapper: `flex flex-col gap-1`

Adopt on Vendors, Assessments, Risk Register. Do not change field names, defaults, or params.

### 5.6 `components/data-table-shell.tsx` (optional, recommended)

```tsx
type DataTableShellProps = {
  title?: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  footer?: ReactNode;
  children: ReactNode;
};
```

- Uses the `SectionCard` shell with a flush body.
- Children are the existing `<Table>`.
- Footer is the existing `<Pagination>`.
- Keep the `div.overflow-x-auto` inside `Table`; do not remove it.

If a page's table already has a bespoke header, skip this component and only restyle the wrapper.

### 5.7 Existing components to restyle, not replace

| Component | Change |
| --- | --- |
| `components/empty-state.tsx` | Keep the current full/compact icon sizes; add a `rounded-xl bg-muted` tile; keep the current `text-sm` title and `text-xs` copy |
| `components/pagination.tsx` | Keep the current `text-xs` label; compact outline buttons; keep query-param behavior |
| `components/view-toggle.tsx` | Segmented control styling; keep cookie + `router.refresh()` |
| `components/dashboard-charts.tsx` | Colours already use RAG tokens; restyle tooltip/axis/grid via the existing `components/ui/chart.tsx`; do not add charts |
| `components/vendor-timeline.tsx` | Restyle dots/lines and colour hierarchy; keep current font sizes, data and translations |
| `components/assessment-timeline.tsx` | Same treatment; keep current font sizes and contribution grid data |
| `components/progress-bar.tsx` | Optional tone prop; keep the current track height |
| `components/score-badge.tsx` | Pill typography; keep RAG mapping |
| `components/assessment-status-badge.tsx` | Pill typography; keep status styles |
| `components/data-table-column-header.tsx` | Match the table-header style; keep the current text size and sort buttons |

Do not build a custom Sheet, Dialog, Toast, Tooltip, Select, or Dropdown. The app already has:
`components/ui/sheet.tsx`, `dialog.tsx`, `sonner.tsx`, `tooltip.tsx`, `select.tsx`,
`dropdown-menu.tsx`.

---

## 6. Execution plan

### Batch 0 - Baseline and guardrails (0.5 day)

Goal: prove the starting point is green and capture before images.

Steps:

1. Read `AGENTS.md`, this document, and the mockups.
2. Create a branch: `git checkout -b ui-revamp`.
3. If the working tree already contains unrelated in-progress changes (a version bump, vendor-form
   work, etc.), branch from the intended base commit and keep those changes out of the revamp
   commits. Do not revert someone else's work.
4. Ensure the dev and test databases are migrated:
   - `npm run db:migrate`
   - `DATABASE_URL=".../mitch_risk_test?schema=public" npx prisma migrate deploy`
     (PowerShell: `$env:DATABASE_URL=".../mitch_risk_test?schema=public"; npx prisma migrate deploy`)
5. Run `npm run precheck` and `npm run test`. On Windows, if `format:check` reports CRLF-only differences, use the `--end-of-line auto` Prettier check described in section 9; do not reformat the whole tree.
6. Capture before screenshots at 1440x1000 of:
   - `/dashboard`, `/vendors`, a vendor detail, `/assessments`, `/risk-register`,
     `/admin/general`, `/admin/users`, `/admin/appearance`
   - Light and dark.
7. Record any pre-existing failures; do not fix unrelated issues in this branch.

Acceptance: baseline commands pass; screenshots are stored outside the repository for comparison.

### Batch 1 - Tokens, fonts, page-header token, sidebar (1-1.5 days)

Files:

- `app/globals.css`
- `app/layout.tsx`
- `lib/theme-tokens.tsx`
- `components/ui/sidebar.tsx`
- `components/app-sidebar.tsx`

Steps:

1. Apply the colour token tables from section 4.1 to `:root` and `.dark`.
2. Add `--font-subtext: var(--font-geist);`, `--tracking-label: 0.07em;` and `--radius-header: 1.125rem;` to `@theme inline`.
3. Add Poppins in `app/layout.tsx` as described; rename the Geist variable; add the classes to `<html>`.
4. Update `lib/theme-tokens.tsx` so `primaryHex` drives `--primary`, `--primary-foreground`, `--ring` and `--sidebar-primary` in both themes. Keep the exact hex in light mode; in dark mode, lighten the same hue only as far as needed to reach `relativeLuminance >= 0.14`, then derive the foreground with `foregroundFor()` on the chosen value.
5. Apply the sidebar changes in section 4.4.
6. Inspect the app with:
   - blank `primaryHex` (default indigo)
   - a bright custom primary (e.g. `#e11d48`) to confirm buttons, input focus glow and active sidebar icon/ring all use it in light and dark
   - a dark custom primary (e.g. `#1e3a8a`) to confirm dark mode shows a legible lightened version of the same blue, not indigo
   - radius 10 and 14 to confirm the existing slider still works
   - light, dark, collapsed sidebar, RTL (Arabic)

Acceptance:

- Tokens apply across the app without page edits.
- Sidebar active treatment reflects the mockup at 1440px while keeping the current group-label size.
- The saved Primary colour drives the Save button, focus glow and active sidebar icon/ring in both themes.
- Existing appearance settings still override the defaults.
- The existing radius default and slider behavior are unchanged.
- No font size is reduced from the current application scale.
- `npm run precheck` passes.
- Unit and integration tests pass.
- No hardcoded colours added.

Radius decision: existing installs keep their current radius behavior. The default remains 10px; admins can choose 12px in Appearance if they want the fuller mockup look. Do not change the schema default, do not change the theme-token fallback, and do not write a migration.

### Batch 2 - Primitive polish (1.5-2 days)

Files: the primitive table in section 4.5.

Steps:

1. Change card chrome (tinted head bands, borders, grouping), table typography, badges, tabs, dialogs/sheets, pagination and view toggle without reducing existing font sizes or card padding.
2. Do not change any page markup in this batch.
3. Check the densest screens:
   - Assessment detail (forms, tabs, tables)
   - Vendor edit (form card)
   - Admin email settings (long form)
   - Users manager (table + dialogs)
4. Check mobile at 390px: no horizontal page overflow except inside table wrappers.
5. Check RTL: no physical `ml/mr/pl/pr` introduced.

Acceptance:

- No functional change.
- No current font size is reduced and existing spacing is preserved; structure comes from chrome and grouping.
- All tables still scroll on mobile.
- Form controls still 16px text on mobile.
- `e2e/regression-visual.spec.ts` passes (tables, radius, theme).
- `e2e/rbac-viewer.spec.ts` still passes.

### Batch 3 - Shared composites (2 days)

Files:

- Create `components/page-header.tsx`
- Create `components/section-card.tsx`
- Create `components/settings-section.tsx`
- Create `components/filter-bar.tsx`
- Create `components/filter-field.tsx`
- Create `components/data-table-shell.tsx` (optional)
- Extend `components/stat-card.tsx`
- Restyle `components/empty-state.tsx`, `components/progress-bar.tsx`,
  `components/score-badge.tsx`, `components/assessment-status-badge.tsx`,
  `components/pagination.tsx`, `components/view-toggle.tsx`,
  `components/data-table-column-header.tsx`

Add focused tests only where the existing test setup supports them:

- Vitest is node-only (`vitest.config.ts`) and includes only `lib/**/*.test.ts`,
  `app/**/*.test.ts`, and `scripts/**/*.test.ts`.
- There is no jsdom, happy-dom, or Testing Library dependency. Do not add them for this revamp.
- Validate the presentational composites with Playwright and manual screenshots instead.
- If a composite contains pure logic worth testing (for example a tone-to-class map), extract it to
  `lib/` and add a `.test.ts` there.

Acceptance:

- Components compile under strict TypeScript.
- No `any`.
- No comments.
- Components use tokens and logical properties.
- `npm run precheck` and `npm run test` pass.
- The pilot pages and Playwright specs cover the rendered behaviour.

### Batch 4 - Pilot pages (3 days)

Pages:

1. `app/(internal)/dashboard/page.tsx`
2. `app/(internal)/vendors/page.tsx` and `app/(internal)/vendors/vendors-table.tsx`
3. `app/(internal)/risk-register/page.tsx`
4. `app/(internal)/vendors/[vendorId]/page.tsx`
5. `app/(internal)/admin/general/page.tsx`
6. `app/(internal)/admin/users/page.tsx`
7. `app/(internal)/admin/appearance/page.tsx`

Steps per page:

- Replace the h1 + subtitle block with `PageHeader`.
- Wrap filter forms in `FilterBar`; replace labels with `FilterField`.
- Replace content cards with `SectionCard` where it fits.
- Add icons/tone to `StatCard` where a stat already exists.
- Restyle table wrappers and badge cells via the primitives; do not change columns or sorting.
- Keep every permission guard and existing button visibility.
- Keep empty states; restyle through `EmptyState`.
- Keep Vendor detail tabs and `UrlTabs`; do not collapse them into the mockup's single page.

Acceptance:

- All seven pages visually reflect the mockups in light and dark while preserving the current font sizes, spacing, and radius defaults.
- No new database queries.
- No new translation keys.
- Dashboard mobile header test passes.
- Vendor list sorting and view toggle pass.
- Vendor detail tab URLs still work.
- `npm run precheck`, `npm run test`, and the relevant Playwright specs pass.

### Batch 5 - Remaining internal pages (3-5 days)

Apply the same pattern. Group the work; review after each group.

Vendors:

- `vendors/new/page.tsx`
- `vendors/[vendorId]/edit/page.tsx`
- `vendors/import/page.tsx`
- `vendors/bulk-send/page.tsx`
- `vendors/compare/page.tsx`
- `vendors/[vendorId]/frameworks/[frameworkId]/page.tsx`

Assessments:

- `assessments/page.tsx`, `assessments/assessments-table.tsx`
- `assessments/[assessmentId]/page.tsx` and its client forms (header, tabs, cards only)

Templates:

- `templates/page.tsx`, builder, preview, import

Frameworks:

- list, detail, controls, gaps, import

Other workspace:

- `risk-register` (already in Batch 4)
- `self-assessment`
- `trust-center` manager
- `profile`
- `settings` (landing/redirect only, if present)

Admin (all sections):

- `general`, `appearance` (Batch 4)
- `email`, `email-tracking`
- `scoring`, `scheduling`
- `storage`
- `users` (Batch 4), `roles`
- `sign-in`, `rate-limits`
- `api`, `webhooks`
- `trust-center`, `audit`, `health`

Auth and public:

- Login and first-run: tokens and fonts only; no PageHeader.
- Vendor portal (`app/portal/[token]`) and public Trust Center (`app/trust`): verify tokens, dark
  mode, contrast, and Arabic. Do not restructure unless separately approved.

Acceptance per group:

- No page keeps the old bare `h1` + subtitle block except intentionally exempt pages; `PageHeader` preserves the `text-2xl` title size.
- All cards use the new chrome while preserving current font sizes and padding.
- No functional changes.
- `npm run precheck` passes after each group.

### Batch 6 - Hardening and final verification (2 days)

Checklist:

- Light and dark on 1440px, 1024px, 768px, 390px.
- Arabic RTL: sidebar, page header actions, tables, filter bars, dialogs, sheets.
- Japanese, Korean, Simplified Chinese font fallback.
- Keyboard focus order and visible focus rings.
- Contrast: muted text, badges, sidebar group labels, table headers.
- `npm run precheck`
- `npm run test`
- `npm run build`
- `npm run test:e2e` (production build, test database, `CRON_SECRET`, port 3000 free)
- Regenerate docs screenshots locally:
  `npx playwright test e2e/screenshots.spec.ts`
  Then review and commit `docs/screenshots/*.png`.
- Remove any temporary scripts or notes.
- Update `AGENTS.md` only if a new permanent convention was introduced.

Final acceptance: Definition of Done in section 11.

---

## 7. Page adoption matrix

Use this as the working checklist. "Batch" is the first batch where the page must be complete.

| Area | Pages | Batch |
| --- | --- | --- |
| Dashboard | dashboard | 4 |
| Vendors | list, detail, new, edit, import, bulk-send, compare, framework detail | 4 (list/detail), 5 (rest) |
| Assessments | list, detail | 5 |
| Templates | list, builder, preview, import | 5 |
| Frameworks | list, detail, controls, gaps, import | 5 |
| Risk register | risk register | 4 |
| Trust Center | manager | 5 |
| Admin | general, users, appearance | 4 |
| Admin | email, email-tracking, scoring, scheduling, storage, roles, sign-in, rate-limits, api, webhooks, trust-center, audit, health | 5 |
| Workspace | self-assessment, profile | 5 |
| Auth | login, first-run | 6 (visual QA only) |
| Public | vendor portal, trust center | 6 (visual QA only) |

Pages exempt from `PageHeader`: `/login`, `/setup`, the vendor portal (`/portal/[token]`), the public
Trust Center (`/trust`), and any full-screen editor that already owns its own page-level header.
Before Batch 4, record the final exemption list so implementers do not guess.

---

## 8. i18n, RTL, and accessibility

### i18n

- Reuse existing translation keys. Do not introduce new copy in Batches 1-4.
- If a new label is unavoidable:
  - Add it to all 12 `messages/*.json` catalogs.
  - Run the key-parity unit test.
  - Do not add a single-language fallback.
- Name translators `translations`, never `t`.
- Client components use `useTranslations`; server components use `getTranslations`.

### RTL

- Use logical utilities only: `ms-`, `me-`, `ps-`, `pe-`, `start-`, `end-`, `text-start`,
  `text-end`, `rounded-s-*`, `rounded-e-*`.
- Do not add `ml-`, `mr-`, `pl-`, `pr-`, `left-`, `right-` in new code.
- The page header action row must push to the correct side via `ms-auto`.
- Test the Arabic locale on Vendors, Risk register, Admin users, and a detail page.

### Accessibility

- One `h1` per page, provided by `PageHeader`.
- Keep focus-visible rings on every interactive element.
- Icon-only buttons need `aria-label`.
- Table headers remain `<th>`.
- Status is never conveyed by colour alone: keep text in badges.
- Do not hide controls behind hover on touch devices.
- Minimum target size: 32px for icon buttons, 36px for form controls.
- Run a keyboard pass on filters, tabs, dialogs, and the sidebar.

---

## 9. Testing and verification

Run after every batch:

```bash
npm run precheck
```

After changes that touch settings or shared UI:

```bash
npm run test
npm run build
```

Before final sign-off:

```bash
npm run test:e2e
npx playwright test e2e/screenshots.spec.ts
```

E2E prerequisites (from `AGENTS.md`):

- `DATABASE_URL` must point at a database whose name contains `test`.
- Kill anything on port 3000.
- Production build is required.
- `CRON_SECRET` is required and is injected by the Playwright config.
- `EVIDENCE_STORAGE_PATH` is pinned by the config.

Specs expected to be sensitive:

| Spec | What to check |
| --- | --- |
| `e2e/regression-visual.spec.ts` | Width parity, wide page width, mobile table scroll, dashboard mobile header, radius restore, dark background |
| `e2e/screenshots.spec.ts` | Regenerate docs images after the final batch |
| `e2e/rbac-viewer.spec.ts` | Gated controls still hidden for Viewer |
| `e2e/settings-user-create.spec.ts` | Users page still creates users |
| `e2e/settings-toggle-persist.spec.ts` | Settings toggles still persist |
| `e2e/i18n.spec.ts` | Locale switching and RTL |

Vitest is node-only: add unit tests only for pure logic extracted to `lib/`. Presentational composites are validated through Playwright and manual screenshots. Do not add jsdom, Testing Library or whole-DOM snapshot tests.

On Windows, `npm run precheck` can fail because the working copy uses CRLF while Prettier expects LF. Run the equivalent Prettier check with `--end-of-line auto` locally, or normalize the working copy to LF. CI runs on LF and is the authoritative format check.

---

## 10. Risks and rollback

| Risk | Mitigation |
| --- | --- |
| Existing radius default (10) differs from the mockup's fuller radius | Accepted. Admins can choose 12 in Appearance; do not migrate data |
| Custom tenant primary colour hides indigo | Expected; `ThemeTokens` is authoritative |
| Poppins lacks Arabic/CJK glyphs | System fallback; visual QA in Batch 6; optional Noto follow-up |
| Card chrome changes break long forms | Check assessment detail and admin email forms in Batch 2; keep current padding and font sizes |
| Reducing type size hurts readability | Keep the current 12px pills and 14px table/label text; check contrast |
| Sidebar collapsed mode misaligns | Test `group-data-[collapsible=icon]` explicitly |
| Table header uppercase hurts scanability | Keep labels short; do not change column names |
| E2E screenshot drift | Regenerate docs screenshots intentionally; do not commit accidental diffs |
| Scope creep into new stats/matrices/sheets | Enforce section 2 |

Rollback:

- Each batch is one commit (or a small commit series) on `ui-revamp`.
- Revert the batch commit to restore the previous look.
- Tokens and primitives are isolated from logic; no data migrations are involved.

---

## 11. Definition of Done

- [ ] Token tables applied in `app/globals.css`, light and dark.
- [ ] Poppins + Geist wired through `next/font`; no layout shift.
- [ ] Existing radius default and settings behavior are unchanged; only the page-header radius token is added.
- [ ] Current font sizes and card padding are preserved; no readability regression.
- [ ] Sidebar active treatment reflects the mockup while keeping the current group-label size.
- [ ] Saved Primary colour drives buttons, focus glows, and the active sidebar icon/ring in both themes.
- [ ] Primitives restyled; no behaviour change.
- [ ] `PageHeader`, `SectionCard`, `SettingsSection`, `FilterBar`, `FilterField` built and tested.
- [ ] `StatCard` supports `ReactNode` icons and tones without breaking existing callers.
- [ ] Pilot pages (Batch 4) complete.
- [ ] Remaining internal pages (Batch 5) complete.
- [ ] Light/dark, mobile, RTL, and CJK/Latin fallback checked.
- [ ] `npm run precheck` passes.
- [ ] `npm run test` passes.
- [ ] `npm run build` passes.
- [ ] `npm run test:e2e` passes.
- [ ] `docs/screenshots/*.png` regenerated and reviewed.
- [ ] No placeholders, TODOs, or dead code.
- [ ] No new translation keys unless added to all 12 catalogs.
- [ ] No schema, action, API, or permission changes.

---

## 12. Decisions and defaults

Fixed defaults:

- Keep the current font-size scale and do not introduce tiny labels.
- Keep the current 10px radius default and all existing values. No migration. Admins can choose 12px in Appearance for the fuller mockup look.
- Keep the current 24px card padding; density comes from chrome, not reduced spacing or type.
- The saved Primary colour drives buttons, focus glows and the sidebar accent in both themes. Dark mode keeps the same hue and lightens it only as far as needed to reach 3:1 against the dark background.

Remaining decisions:

| # | Decision | Recommendation |
| --- | --- | --- |
| 1 | Poppins for all Latin UI, system fallback for Arabic/CJK? | Yes. Do not bundle CJK fonts in this phase |
| 2 | Add vendor/assessment stat strips? | Defer. Requires new aggregate queries |
| 3 | Add the risk matrix? | Defer. Requires likelihood/impact fields |
| 4 | Restyle public portal/Trust Center? | Visual QA only; tokens carry over |
| 5 | Allow a follow-up Noto font phase? | Yes, only if Batch 6 shows unacceptable Arabic/CJK fallback |

If any decision changes, update this document before executing the affected batch.

---

## Appendix A - Mockup to app mapping

| Mockup | App page | Keep in the app | Do not copy |
| --- | --- | --- | --- |
| `mockups/dashboard.html` | `app/(internal)/dashboard/page.tsx` | Stat tiles, SectionCard, chart card shell, compact table | Sample data, the extra review/coverage cards unless data exists |
| `mockups/vendors.html` | `app/(internal)/vendors/page.tsx` | PageHeader, FilterBar, card/table styling, RAG donut | Stat strip, new-vendor sheet |
| `mockups/vendor-detail.html` | `app/(internal)/vendors/[vendorId]/page.tsx` | PageHeader with meta, SectionCard, progress rows, profile rows, timeline | Single-page layout; keep URL tabs |
| `mockups/assessments.html` | `app/(internal)/assessments/page.tsx` | FilterBar, table shell, status pills, progress cells | Stat cards unless a summary query is added |
| `mockups/findings.html` | `app/(internal)/risk-register/page.tsx` | Stat tiles, FilterBar, table, severity pills | Risk matrix, framework bars (no data) |
| `mockups/admin-general.html` | `app/(internal)/admin/general/page.tsx` | PageHeader, SettingsSection, save bar, side notes | "Where this appears"/"Current instance" cards |
| `mockups/admin-users.html` | `app/(internal)/admin/users/page.tsx` | PageHeader, table styling, status pills | Invite sheet; keep UsersManager flow |

## Appendix B - Quick command checklist

```bash
# Batch start
git checkout -b ui-revamp
npm run precheck

# After settings/theme changes
npm run db:migrate
DATABASE_URL="postgresql://.../mitch_risk_test?schema=public" npx prisma migrate deploy
# PowerShell: $env:DATABASE_URL="postgresql://.../mitch_risk_test?schema=public"; npx prisma migrate deploy
npm run test

# Before handing back
npm run precheck
npm run build

# E2E (production build, test DB, free port 3000)
npm run test:e2e

# Docs screenshots (local only)
npx playwright test e2e/screenshots.spec.ts
```
