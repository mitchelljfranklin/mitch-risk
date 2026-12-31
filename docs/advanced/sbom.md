# Software Bill of Materials (SBOM)

This document lists every direct software dependency used by Mitch‑Risk v1.9.3-rc.1, organised by functional purpose. It is intended for security reviewers, compliance assessors, and procurement teams evaluating the platform for organisational use.

## Runtime Requirements

| Component | Minimum Version | Notes |
|-----------|----------------|-------|
| Node.js | 26.15.1 | JavaScript runtime (LTS) |
| PostgreSQL | 17 | Relational database server |
| Docker (optional) | 24+ | Container runtime for self-hosted deployment |

## Runtime Dependencies

### Framework & Runtime

| Package | Version | License | Purpose |
|---------|---------|---------|---------|
| [next](https://npmjs.com/package/next) | 16.5.3 | MIT | Full-stack React framework (App Router, Server Components, Server Actions) |
| [react](https://npmjs.com/package/react) | 19.3.1 | MIT | UI library |
| [react-dom](https://npmjs.com/package/react-dom) | 19.3.1 | MIT | React DOM renderer |
| [next-intl](https://npmjs.com/package/next-intl) | 4.17.5 | MIT | Cookie-based locale resolution, message catalogs, and localized formatting |

### Database & ORM

| Package | Version | License | Purpose |
|---------|---------|---------|---------|
| [prisma](https://npmjs.com/package/prisma) | 7.10.1 | Apache-2.0 | Type-safe ORM — schema management, migrations, query engine |
| [@prisma/client](https://npmjs.com/package/@prisma/client) | 7.10.1 | Apache-2.0 | Generated Prisma client for type-safe database access |
| [@prisma/adapter-pg](https://npmjs.com/package/@prisma/adapter-pg) | 7.10.1 | Apache-2.0 | Driver adapter connecting Prisma to PostgreSQL via node-postgres |
| [pg](https://npmjs.com/package/pg) | 8.23.1 | MIT | PostgreSQL client library used by the Prisma driver adapter |

### Authentication & Security

| Package | Version | License | Purpose |
|---------|---------|---------|---------|
| [next-auth](https://npmjs.com/package/next-auth) | 5.0.0-beta.32 | ISC | Authentication framework — session management, SSO (OIDC), credentials |
| [bcryptjs](https://npmjs.com/package/bcryptjs) | 3.0.3 | BSD-3-Clause | Password hashing (12 rounds) and API key verification |
| [zod](https://npmjs.com/package/zod) | 4.6.7 | MIT | Schema validation for all external input (forms, API bodies, imports) |

### UI Components & Styling

| Package | Version | License | Purpose |
|---------|---------|---------|---------|
| [radix-ui](https://npmjs.com/package/radix-ui) | 1.10.0 | MIT | Unstyled accessible UI primitives (dialogs, selects, tabs, tooltips) |
| [@radix-ui/react-alert-dialog](https://npmjs.com/package/@radix-ui/react-alert-dialog) | 1.2.7 | MIT | Confirmation dialog primitive |
| [@radix-ui/react-slot](https://npmjs.com/package/@radix-ui/react-slot) | 1.5.5 | MIT | Component composition utility (asChild pattern) |
| [tailwind-merge](https://npmjs.com/package/tailwind-merge) | 3.7.3 | MIT | Resolves Tailwind class conflicts |
| [class-variance-authority](https://npmjs.com/package/class-variance-authority) | 0.7.1 | Apache-2.0 | Component variant management (cva pattern) |
| [clsx](https://npmjs.com/package/clsx) | 2.1.1 | MIT | Conditional class name builder |
| [tw-animate-css](https://npmjs.com/package/tw-animate-css) | 1.5.0 | MIT | Animation utilities for Tailwind |
| [lucide-react](https://npmjs.com/package/lucide-react) | 1.96.0 | ISC | Icon library |
| [sonner](https://npmjs.com/package/sonner) | 2.0.8 | MIT | Toast notification system |
| [cmdk](https://npmjs.com/package/cmdk) | 1.1.1 | MIT | Command palette / combobox primitive |
| [next-themes](https://npmjs.com/package/next-themes) | 0.4.6 | MIT | Light/dark theme switching |

### Data Display & Charts

| Package | Version | License | Purpose |
|---------|---------|---------|---------|
| [recharts](https://npmjs.com/package/recharts) | 3.11.3 | MIT | Radar charts and bar charts on the dashboard |
| [@tanstack/react-table](https://npmjs.com/package/@tanstack/react-table) | 9.3.8 | MIT | Sortable, filterable table primitives |

### Rich Text & Markdown

| Package | Version | License | Purpose |
|---------|---------|---------|---------|
| [react-markdown](https://npmjs.com/package/react-markdown) | 10.1.0 | MIT | Renders Markdown help text in the vendor portal |
| [@uiw/react-md-editor](https://npmjs.com/package/@uiw/react-md-editor) | 4.2.8 | MIT | WYSIWYG Markdown editor for question help text (template builder) |
| [marked](https://npmjs.com/package/marked) | 18.4.4 | MIT | Markdown parser used server-side |

### Email

| Package | Version | License | Purpose |
|---------|---------|---------|---------|
| [nodemailer](https://npmjs.com/package/nodemailer) | 11.1.0 | MIT-0 | SMTP email delivery (invites, reminders, escalations) |
| [react-email](https://npmjs.com/package/react-email) | 6.11.23 | MIT | Email components and HTML rendering |
| [sanitize-html](https://npmjs.com/package/sanitize-html) | 2.19.0 | MIT | Sanitizes rendered email HTML before injection |

### File Storage

| Package | Version | License | Purpose |
|---------|---------|---------|---------|
| [@aws-sdk/client-s3](https://npmjs.com/package/@aws-sdk/client-s3) | 3.1197.0 | Apache-2.0 | S3-compatible file storage (evidence, attachments) |
| [@azure/storage-blob](https://npmjs.com/package/@azure/storage-blob) | 12.34.0 | MIT | Azure Blob Storage alternative for file storage |

### Document Generation

| Package | Version | License | Purpose |
|---------|---------|---------|---------|
| [@react-pdf/renderer](https://npmjs.com/package/@react-pdf/renderer) | 4.9.2 | MIT | Server-side PDF generation (assessment and framework compliance reports) |

### Utilities

| Package | Version | License | Purpose |
|---------|---------|---------|---------|
| [dotenv](https://npmjs.com/package/dotenv) | 18.0.10 | BSD-2-Clause | Environment variable loading |
| [tsx](https://npmjs.com/package/tsx) | 4.23.16 | MIT | TypeScript execution for seed scripts |

## Build & Development Dependencies

These packages are used during development and CI only — they are not included in the production Docker image.

| Package | Version | License | Purpose |
|---------|---------|---------|---------|
| [typescript](https://npmjs.com/package/typescript) | 6.0.3 | Apache-2.0 | Static type checking |
| [eslint](https://npmjs.com/package/eslint) | 10.17.0 | MIT | Code quality linting |
| [eslint-config-next](https://npmjs.com/package/eslint-config-next) | 16.5.3 | MIT | Next.js-specific lint rules |
| [prettier](https://npmjs.com/package/prettier) | 3.10.3 | MIT | Code formatting |
| [prettier-plugin-tailwindcss](https://npmjs.com/package/prettier-plugin-tailwindcss) | 0.8.1 | MIT | Tailwind class sorting |
| [tailwindcss](https://npmjs.com/package/tailwindcss) | 4.3.5 | MIT | CSS framework (compiled at build) |
| [@tailwindcss/postcss](https://npmjs.com/package/@tailwindcss/postcss) | 4.3.5 | MIT | PostCSS integration for Tailwind |
| [@tailwindcss/typography](https://npmjs.com/package/@tailwindcss/typography) | 0.5.20 | MIT | Typography presets for rendered Markdown (compiled at build time) |
| [vitest](https://npmjs.com/package/vitest) | 5.1.2 | MIT | Unit and integration test framework |
| [@playwright/test](https://npmjs.com/package/@playwright/test) | 1.66.1 | Apache-2.0 | End-to-end browser testing |
| [vitepress](https://npmjs.com/package/vitepress) | 2.0.0-alpha.21 | MIT | Documentation site generator |
| [vite-tsconfig-paths](https://npmjs.com/package/vite-tsconfig-paths) | 6.1.1 | MIT | Path alias resolution for tests |
| [@types/node](https://npmjs.com/package/@types/node) | 26.6.12 | MIT | Node.js type definitions |
| [@types/react](https://npmjs.com/package/@types/react) | 19.3.4 | MIT | React type definitions |
| [@types/react-dom](https://npmjs.com/package/@types/react-dom) | 19.3.0 | MIT | React DOM type definitions |
| [@types/nodemailer](https://npmjs.com/package/@types/nodemailer) | 8.0.2 | MIT | Nodemailer type definitions |
| [@types/sanitize-html](https://npmjs.com/package/@types/sanitize-html) | 2.16.2 | MIT | sanitize-html type definitions |

## License Summary

| License | Count | Dependencies |
|---------|-------|--------------|
| MIT | 40 | Next.js, React, Radix UI, Tailwind, Recharts, pg, Zod, and most others |
| Apache-2.0 | 7 | Prisma (3 packages), AWS S3 SDK, Playwright, TypeScript, class-variance-authority |
| BSD-3-Clause | 1 | bcryptjs |
| BSD-2-Clause | 1 | dotenv |
| ISC | 2 | NextAuth, Lucide React |
| MIT-0 | 1 | Nodemailer |

All dependencies use permissive open-source licenses (MIT, Apache-2.0, BSD, ISC, MIT-0). No copyleft-licensed dependencies (GPL, AGPL, LGPL) are present in the dependency tree. Mitch‑Risk itself is licensed under AGPL-3.0.

## Deliberate Upgrade Holds

- **Prisma 8 is deferred until the client and adapters align with the CLI.** The `prisma` CLI has a separate 8.0.1 release, while `@prisma/client` and `@prisma/adapter-pg` remain on 7.10.1. Stay aligned on Prisma 7.10.x until matching 8.x client/adapter packages are available and a full schema/client migration has been validated against this application.
- **TypeScript 7 is deferred until the toolchain supports it.** The native compiler is a major rewrite, and the current `typescript-eslint` line only accepts TypeScript `<6.1.0`. TypeScript 7 is revisited once ESLint, `typescript-eslint`, Next.js, and Prisma all declare support. Dependabot is configured to ignore major updates for Prisma and TypeScript; remove those ignore entries when a hold is lifted.

## Audit Notes

- Runtime is pinned to Node.js **26.15.1** (the current patched 26.x release).
- Full `npm audit` and `npm audit --omit=dev` report **0 vulnerabilities** as of 31 December 2026.
- Build-time overrides pin `domutils` to `4.1.2`, `effect` to `3.22.5`, `minimatch` to `11.0.31`, `mysql2` to `3.27.0`, and `postcss-selector-parser` to `6.1.6`.
- Documentation uses the VitePress 2 alpha line with Vite 8; it is development-only and excluded from the production image.
- The production runner is built from a minimal Debian stage containing only the Node binary, so npm, npx, and corepack are not present in the final image layers; runtime migrations and seeding call the local Prisma CLI directly through Node.
- CI builds the runtime Docker image on every push to master and pull request, asserts that npm, npx, and corepack are absent, and scans the image with Trivy for fixable HIGH/CRITICAL vulnerabilities.
- The Node.js release line is monitored for security patches; apply new 26.x patch releases promptly.

## Regenerating

To produce a current dependency listing:

```bash
npm ls --production --depth=0
npm ls --all --depth=0
```

For a machine-readable SPDX or CycloneDX SBOM, use a tool such as [`@cyclonedx/cyclonedx-npm`](https://www.npmjs.com/package/@cyclonedx/cyclonedx-npm):

```bash
npx @cyclonedx/cyclonedx-npm --output-file sbom.json
```
