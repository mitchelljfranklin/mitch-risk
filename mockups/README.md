# Polished multi-page mockup

A second pass over the TREK-style direction, this time using the recommended combination:
shadcn-compatible tokens, a small set of shared composites, and polished patterns installed
from the same ecosystem. The earlier static mockup files are untouched.

**Start here:** open [`dashboard.html`](dashboard.html) in a browser.

## Pages

| Page | Demonstrates |
| --- | --- |
| `dashboard.html` | Stat tiles, area chart, severity bars, recent-activity table, review list |
| `vendors.html` | Stat strip, filters, card/row toggle, RAG donuts, new-vendor sheet, toast |
| `vendor-detail.html` | Detail hero, score breakdown, assessment history, findings, profile, timeline |
| `assessments.html` | Status summary, filter bar, progress column, dense data table |
| `findings.html` | Severity summary, risk matrix, findings table, framework breakdown |
| `admin-general.html` | Settings header, tinted section cards, save bar, side notes |
| `admin-users.html` | Role/status table, invite-user sheet, toast |

The dark strip at the top is mockup chrome, not app UI. It switches pages (all seven) and
light/dark mode. Dark mode is remembered in `localStorage`.

## Shared composites

These are the pieces worth building in the real app; everything else is tokens.

| Mockup class | Suggested component | Used on |
| --- | --- | --- |
| `.page-head` | `PageHeader` | all pages |
| `.stat-card` | `StatCard` | dashboard, vendors, vendor detail, assessments, findings |
| `.section-card` | `SectionCard` (title, hint, action, flush body) | dashboard, list pages |
| `.settings-card` | `SettingsSection` (tinted head band + body) | admin |
| `.table-card` + table styles | `DataTableShell` | dashboard, vendors, assessments, findings, users |
| `.sheet-root` | `EntitySheet` (slide-out form, footer actions) | vendors, admin users |
| `.toast` | Sonner is already installed; keep it | all actions |
| `.progress` | `ScoreBar` / progress | vendor detail, findings |
| `.matrix` | `RiskMatrix` | findings |
| `.timeline` | `ActivityTimeline` | vendor detail |

The sidebar active state is the TREK pattern: white card, hairline ring, small shadow, and
an accent-filled icon tile. Group labels are 9.5px Geist, uppercase, wide tracking.

## What is wired

- Page switcher and theme toggle.
- Vendors: card/rows toggle; **New vendor** opens a sheet; submit closes it and shows a toast.
- Admin users: **Invite user** opens a sheet; submit closes it and shows a toast.
- Vendor rows and cards link to the detail page; nav links resolve between pages.
- Buttons labelled Export, Compare, etc. are intentionally inert.

All vendor, assessment, user and finding data is illustrative. The "Session" card on
`admin-general.html` is included to show a second settings pattern; it is not part of the
current General page composition.

## Build

The seven root HTML files are generated so the shell, nav and icons stay identical:

```bash
node build.mjs
```

- `pages/*.html` — page content only.
- `build.mjs` — shell, navigation groups, page switcher, icon sprite.
- `assets/styles.css` — tokens and all components.
- `assets/app.js` — theme, page switcher, sheets, toasts, view toggle.
- `assets/icons.svg` — cached lucide 0.577 sprite (76 icons), so rebuilds work offline.

Run Prettier over the output after building, as the root `format:check` covers this folder.

## Applying it to the app

1. Apply a shadcn theme preset for the tokens (indigo accent, slate neutral, large radius)
   with `npx shadcn@latest apply <preset> --only theme,font`.
2. Add the composites above as shared components; they are small and token-driven.
3. Adopt `PageHeader` first (it appears on ~64 screens), then `SectionCard` and
   `DataTableShell`, then page-specific layouts.
4. Keep the existing shadcn primitives; only their variants and token values change.

TREK is AGPL-3.0: use its token values and composition as reference, not its component
source. The tokens, spacing and layout in this mockup are original implementations of the
same design language.
