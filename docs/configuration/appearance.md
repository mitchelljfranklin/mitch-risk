# Appearance & Branding

Mitch‑Risk supports full visual customisation to match your organisation's identity. All settings are configured under **Admin → Appearance** and require the **Settings: manage** permission.

Changes take effect immediately — no restart or rebuild required. The Appearance page includes a live light/dark brand preview, a contrast check, a page-width rules summary and the last-updated audit stamp.

---

## Organisation Name & Logo

### Organisation Name

Set under **Admin → General**. The organisation name appears in:

- The **sidebar header** (next to the logo)
- The **login screen**
- **Email signatures** (via the `{{appName}}` template token)
- **PDF reports**
- The **browser tab title**

### Logo

Upload under **Admin → Appearance**. Supported formats: **PNG, JPG, GIF, or WEBP** (SVG is not accepted for security reasons).

The logo appears in:

- The **sidebar header** — displayed above the organisation name
- The **login screen** — centred above the sign-in form
- The **public Trust Center**

To change it, navigate to **Admin → Appearance** and choose a file to upload or replace the logo. Click **Remove logo** to revert to the text-only organisation name display.

---

## Colour Palette

### Brand Colours

| Setting | Where It Applies |
|---------|-----------------|
| **Primary colour** | Buttons, links, active navigation items, focus rings, toggle switches, and form accents |
| **Secondary colour** | Secondary buttons, badges/pills, and neutral secondary surfaces (light mode only; dark mode keeps the built-in palette) |

Both accept any valid CSS hex colour (e.g. `#2563eb`). Leave a field blank (or click **Reset**) to use the default. The **Contrast check** beside the colour fields shows the WCAG contrast ratio for primary (light and dark accents), secondary and accent text against their tinted surfaces; 4.5:1 or higher marks the row as passing AA. In dark mode the secondary colour keeps the fixed dark-theme palette.

### RAG (Red / Amber / Blue / Green) Palette

The RAG palette is fixed. It is a semantic risk signal, not a branding setting, so it is not
configurable in Appearance.

| Colour | Fixed value | Used for |
|--------|-------------|----------|
| **RAG red** | `#dc2626` | Critical risk, deficient scores, never-assessed coverage freshness |
| **RAG amber** | `#d97706` | High risk, borderline scores, stale coverage freshness |
| **RAG blue** | `#2563eb` | Medium risk |
| **RAG green** | `#16a34a` | Low risk, compliant scores, fresh coverage freshness |
| **RAG unscored** | `#9ca3af` | Scores with no scorable questions (grey unscored; coverage freshness uses red/amber/green) |

The direction reverses by metric:

- **Risk, severity, and vendor tier** badges use Critical red, High orange, Medium blue, and Low
  neutral (Low bars and accents use green) because higher risk is worse.
- **Scores and compliance** use high green, medium orange, low red because a higher score is
  better. The score thresholds remain configurable under **Admin → Scoring**.
- **Coverage freshness** uses assessed-in-window green, stale amber, and never-assessed red; copy
  frames it as freshness rather than vendor compliance.
- **Workflow status and progress, feedback, and expiry** use the semantic primary, muted, success,
  warning, info, and destructive tokens, not the RAG palette.
- Metadata (question types, tags, control codes, template versions) stays neutral.
- Blue is the Medium risk level; it is not a score band.

> RAG colours are data-only for scores, compliance, severity, risk indicators, and coverage
> freshness — they are not used for UI chrome like buttons, links, workflow status/progress, or
> generic feedback. Those use the brand primary/secondary colours or semantic tokens
> (`--primary`, `--muted`, `--success`, `--warning`, `--info`, `--destructive`). The fixed values
> are defined in `app/globals.css` for light and dark modes.

---

## Layout

### Border Radius

Controls how rounded UI elements appear. Accepts values from **0** (sharp corners) to **16** (fully rounded).

Affects: cards, buttons, inputs, dropdowns, modals, badges, and tabs.

### Page Width

| Option | Behaviour |
|--------|-----------|
| **Constrained** (default) | Content is centred with a 72rem maximum width. Provides a focused, readable experience. Data-dense and entity routes still use at least Wide: trust-center management, vendors, assessments, templates, frameworks, risk register and self-assessment. The Admin area (including every admin section), the dashboard and Portfolio overview are always full-width. |
| **Wide** | Content is centred with a 96rem maximum width. A middle ground for large displays that still benefits from a readable line length. |
| **Full** | All page content stretches to the full browser width. Useful for very wide displays or when you want maximum table space. |

Detail, edit, creation, import, and preview routes for vendors, assessments, templates, frameworks and self-assessment share the same content frame (the template preview follows the templates Wide minimum), so moving between them does not change the layout width. The personal profile and other routes follow the configured setting.

On the Appearance page, page width is chosen from three cards (Constrained, Wide, Full width) and border radius has both a number input and a slider. The **Page width rules** card summarises which route groups are always full, which keep a Wide minimum, and which follow this global setting.

---

## How It Works

Appearance settings are stored in the database and served via React Server Components. The `ThemeTokens` component reads the primary, secondary, and radius configuration at request time and injects CSS custom properties into the document head. The fixed RAG palette lives in `app/globals.css` and is not injected. No client-side flickering, no build step, no cache invalidation.

When you change a colour, the new value is written to the database. The next page load picks it up and injects it into the CSS. The primary colour also derives a contrast-safe foreground and `--primary-text`; dark mode lightens a dark custom primary in OKLCH so it stays legible. Logo uploads are handled the same way — the file is stored via the configured storage backend under the managed key prefix and served from the public `/api/brand/logo` route with raster-only MIME types and a one-hour cache.

---

## Resetting to Defaults

Use **Reset to defaults** in the page header (with confirmation) to restore the built-in design tokens: brand colours are cleared, border radius returns to the default, page width returns to Constrained, and any uploaded logo is removed. This also writes an audit entry, which updates the **Last updated** stamp.

**Reset changes** in the sticky save bar only discards unsaved edits in the current form; **Reset** next to a colour field clears that colour back to the built-in default.
