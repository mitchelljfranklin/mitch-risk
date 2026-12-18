# Appearance & Branding

Mitch‑Risk supports full visual customisation to match your organisation's identity. All settings are configured under **Admin → Appearance** and require the **Settings: manage** permission.

Changes take effect immediately — no restart or rebuild required.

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
- The **public Trust Center** and **PDF report headers**

To change it, navigate to **Admin → Appearance** and click the logo area to upload or replace. Click **Remove logo** to revert to the text-only organisation name display.

---

## Colour Palette

### Brand Colours

| Setting | Where It Applies |
|---------|-----------------|
| **Primary colour** | Buttons, links, active navigation items, focus rings, toggle switches, and form accents |
| **Secondary colour** | Hover states, selected backgrounds, accent borders, and secondary UI chrome (light mode only; dark mode keeps the built-in palette) |

Both accept any valid CSS hex colour (e.g. `#2563eb`). Leave a field blank to use the default.

### RAG (Red / Amber / Blue / Green) Palette

The RAG palette is fixed. It is a semantic risk signal, not a branding setting, so it is not
configurable in Appearance.

| Colour | Fixed value | Used for |
|--------|-------------|----------|
| **RAG red** | `#dc2626` | Critical risk, deficient scores |
| **RAG amber** | `#d97706` | High risk, borderline scores |
| **RAG blue** | `#2563eb` | Medium risk |
| **RAG green** | `#16a34a` | Low risk, compliant scores |
| **RAG unscored** | `#9ca3af` | Not yet assessed |

The direction reverses by metric:

- **Risk, severity, and vendor tier** badges use Critical red, High orange, Medium blue, and Low
  neutral (Low bars and accents use green) because higher risk is worse.
- **Scores and compliance** use high green, medium orange, low red because a higher score is
  better. The score thresholds remain configurable under **Admin → Scoring**.
- **Status and expiry** use the semantic success, warning, info, and destructive tokens, not the
  RAG palette.
- Blue is the Medium risk level; it is not a score band.

> RAG colours are **only** for compliance and risk signals — they are not used for UI chrome like
> buttons, links, or status indicators. Those use the brand primary/secondary colours or semantic
> tokens (`--success`, `--warning`, `--info`, `--destructive`). The fixed values are defined in
> `app/globals.css` for light and dark modes.

---

## Layout

### Border Radius

Controls how rounded UI elements appear. Accepts values from **0** (sharp corners) to **16** (fully rounded).

Affects: cards, buttons, inputs, dropdowns, modals, badges, and tabs.

### Page Width

| Option | Behaviour |
|--------|-----------|
| **Constrained** (default) | Content is centred with a 72rem maximum width. Provides a focused, readable experience. Data-dense and entity routes still use at least Wide: audit, email tracking, API, webhooks, users, roles, trust-center management, vendors, assessments, templates, frameworks, risk register and self-assessment. The dashboard and Portfolio overview are always full-width. |
| **Wide** | Content is centred with a 96rem maximum width. A middle ground for large displays that still benefits from a readable line length. |
| **Full** | All page content stretches to the full browser width. Useful for very wide displays or when you want maximum table space. |

Detail, edit, creation and import routes for vendors, assessments, templates, frameworks and self-assessment share the same content frame, so moving between them does not change the layout width. The read-only template preview and personal profile stay focused and narrow.

---

## How It Works

Appearance settings are stored in the database and served via React Server Components. The `ThemeTokens` component reads the primary, secondary, and radius configuration at request time and injects CSS custom properties into the document head. The fixed RAG palette lives in `app/globals.css` and is not injected. No client-side flickering, no build step, no cache invalidation.

When you change a colour, the new value is written to the database. The next page load picks it up and injects it into the CSS. The primary colour also derives a contrast-safe foreground and `--primary-text`; dark mode lightens a dark custom primary in OKLCH so it stays legible. Logo uploads are handled the same way — the file is stored via the configured storage backend under the managed key prefix and served from the public `/api/brand/logo` route with raster-only MIME types and a one-hour cache.

---

## Resetting to Defaults

To restore the default appearance, clear each colour field and save. The application falls back to its built-in design tokens for any blank field. The logo can be removed by clicking **Remove logo**.
