# UI Consistency Update Scheme

**Status:** complete (retained as the page-by-page checklist and delivery log)
**Reference:** `STYLEGUIDE.md` and the live `/style-guide` page
**Rule:** one page at a time. Update, peer review, verify, commit, then mark complete.

This is the working task list for bringing every page and section of the app onto the current
style guide. It is intentionally detailed so a page is not marked complete until its sections,
states, permissions, translations, and responsive behaviour have been checked.

---

## 1. Process for each page

1. Review the page and every listed section against the checklist below.
2. Make the required updates.
3. **Peer review the finished page before moving on.** This is a separate pass focused on
   completeness, correctness, regressions, RBAC, i18n, dark mode, RTL, and responsive layout.
4. Run the relevant verification:
   - `npm run typecheck`
   - `npm run lint`
   - affected unit/integration tests
   - `npm run build`
   - targeted Playwright tests where the page has UI coverage
5. **Commit the page before starting the next one**, e.g.
   `ui(vendors): align vendor detail with the style guide`.
6. Mark the page `[x]` here and record the commit in the page log.

If a page already matches the guide, record “no changes required” after the peer review. Do not
invent changes just to produce a diff.

---

## 2. Per-page review checklist

- [ ] Uses `PageHeader` for the page’s only `h1`; actions are in the header.
- [ ] Uses `SectionCard` / `SettingsSection` / `DataTableShell` / `FilterBar` where appropriate.
- [ ] 24px card padding; current radius and page-width model preserved.
- [ ] Poppins UI text; Geist subtext/labels/numbers; uppercase tracking labels.
- [ ] No raw hex, arbitrary spacing, or new radii; only semantic tokens.
- [ ] Status badges use semantic tokens; risk/severity/tier use fixed RAG.
- [ ] Tinted badges use the semantic/RAG colour on a low-opacity tint.
- [ ] RAG is not used for ordinary chrome.
- [ ] Tables keep sorting, filters, pagination, row links, and empty states.
- [ ] Wide tables scroll; lower-priority columns hide on small screens.
- [ ] Forms keep visible labels, validation, pending states, and confirmations.
- [ ] Sheets follow the editor pattern: title + description, `px-4` form, footer wiring.
- [ ] Dialogs use `ConfirmDialog` with a matching form id.
- [ ] RBAC controls are enforced server-side and hidden in the UI.
- [ ] i18n keys exist in all 12 catalogs; ICU/date formatting is used.
- [ ] Light and dark modes both read correctly.
- [ ] 390/768/1024/1440 checked; no page-level horizontal overflow.
- [ ] RTL and logical properties checked for shared layouts.
- [ ] Focus, labels, icon `aria-hidden`, dialogs, contrast checked.
- [ ] Loading, empty, filtered-empty, and error states reviewed.
- [ ] Relevant tests/build pass; commit created before moving on.

---

## 3. Global / cross-cutting tasks

- [x] **G1 Internal shell** — sidebar, topbar, admin nav, user menu, command palette, idle timer, scroll-to-top, page-width frame.
- [x] **G2 Auth shell** — login/setup/reset layout, brand panel, language switch, form states.
- [x] **G3 Shared composites** — `PageHeader`, `SectionCard`, `SettingsSection`, `StatCard`, `FilterBar`, `DataTableShell`, `EmptyState`, `Pagination`.
- [x] **G4 Status and RAG** — assessment status badges, finding severity, vendor tiers, score/progress, fixed RAG palette, light/dark.
- [x] **G5 Tables** — sortable headers, filters, responsive hiding, row actions, pagination, empty states.
- [x] **G6 Forms** — inputs, selects, comboboxes, checkboxes, errors, sheets, confirmations, pending states.
- [x] **G7 Feedback and states** — toasts, loading skeletons, empty/filtered-empty, error boundaries. Batch 3 added shared `RouteError` boundaries, `PageSkeleton` presets and decorative `aria-hidden` skeletons.
- [x] **G8 i18n/RTL** — key parity, ICU, dates, logical properties, Arabic sample.
- [x] **G9 Accessibility** — focus, labels, keyboard, contrast, dialogs, icon labels.
- [x] **G10 Documentation** — `STYLEGUIDE.md`, `/style-guide`, `AGENTS.md`, user docs kept accurate.
- [x] **G11 Style guide** — live `/style-guide` plus `STYLEGUIDE.md`; current reference.

---

## 4. Authentication

- [x] **A1 Login** — brand panel, credential form, SSO buttons, errors, password reset link, language, idle/session messaging.
- [x] **A2 First-run setup** — organisation/admin form, validation, success, post-setup redirect.
- [x] **A3 Forgot password** — email form, confirmation state, error state, language.
- [x] **A4 Reset password** — password form, invalid/expired token, success, sign-in return.

---

## 5. Core workspace

- [x] **C1 Dashboard** — header/actions, stat cards, score donut, severity bars, status donut, tier chart, attention rail, top controls, highest-risk vendors, activity timeline, empty/loading.
- [x] **C2 No access** — message, role explanation, sign-out/back path.
- [x] **C3 Settings redirect** — legacy route behaviour; confirm no visual surface.
- [x] **C4 Root redirect** — signed-in/signed-out landing behaviour; confirm no visual surface.
- [x] **C5 Profile** — header, profile fields, password, language/preferences, save/error states.
- [x] **C6 Admin landing** — `/admin` redirect/landing behaviour; confirm no visual surface.

---

## 6. Vendors

- [x] **V1 Vendors list** — header actions (compare/export/import/bulk send/new), filters, view toggle, card view, table view, tier/score cells, pagination, empty/filtered-empty.
- [x] **V2 New vendor** — breadcrumbs, header, form, validation, cancel.
- [x] **V3 Import vendors** — file/CSV input, instructions, errors, success, import result.
- [x] **V4 Bulk send** — vendor/template/reviewer selection, filtering, results, email failure states.
- [x] **V5 Vendor compare** — selection view, comparison table, empty/not-enough states.
- [x] **V6 Vendor detail** — header/actions, tier badge, tabs and sections:
  - [x] Overview: score, risk profile, certifications, profile.
  - [x] Compliance: domain compliance, framework heatmaps, customer responsibility.
  - [x] Findings: filters, severity, status, empty state.
  - [x] Assessments: list, new assessment, activity.
- [x] **V7 Edit vendor** — breadcrumbs, header, form, save/cancel.
- [x] **V8 New assessment for vendor** — breadcrumbs, header, form, validation.
- [x] **V9 Vendor framework detail** — header, heatmap/control list, empty state.
- [x] **V10 Vendor comparison detail** — comparison header, assessment columns, score/risk cells.

---

## 7. Assessments

- [x] **AS1 Assessments list** — header export/new, global cards, All/Mine/Overdue scope, filters, sort, table, progress/score/status/due cells, pagination, empty/filtered-empty.
- [x] **AS2 New assessment** — vendor selector, header, form, default reviewer, validation, cancel.
- [x] **AS3 Assessment detail** — header/status/actions, portal link, draft editor, responses/review, findings, evidence, comments, finalise/reopen, empty states.

---

## 8. Templates

- [x] **T1 Templates list** — header/actions, filters, rows, status/version, empty state, pagination.
- [x] **T2 New template** — header, form, validation, cancel.
- [x] **T3 Import template** — file/import input, instructions, errors, success.
- [x] **T4 Template builder** — header/actions, sections, questions, add/reorder/delete, publish/unpublish, preview, empty states.
- [x] **T5 Template preview** — header, read-only question layout, sections, back.
- [x] **T6 New question** — breadcrumbs, header, question form, conditional logic/options, save/cancel.
- [x] **T7 Edit question** — breadcrumbs, header, prefilled form, save/delete/cancel.

---

## 9. Frameworks

- [x] **F1 Frameworks list** — header/actions, cards/table, control counts, import/gaps links, delete confirmation, empty state.
- [x] **F2 Import framework** — file/import input, instructions, errors, success.
- [x] **F3 Framework gaps** — header, filters, gaps table, vendor/control cells, empty state.
- [x] **F4 Framework detail** — header/actions, controls list, coverage/status, empty state.
- [x] **F5 Control detail** — header, mappings, vendor coverage, empty state.

---

## 10. Risk register and self-assessment

- [x] **R1 Risk register** — header, stat cards, filters, status/severity/vendor/sort, grouped finding table, empty/filtered-empty.
- [x] **S1 Self-assessment list** — header, list/cards, status, empty state.
- [x] **S2 New self-assessment** — header, form, templates, start flow, errors.

---

## 11. Trust Center

- [x] **TC1 Trust Center manager** — header, publish toggle, sections, badges, documents, subprocessors, preview, upload/delete states.
- [x] **TC2 Admin trust center settings** — page or redirect, settings form, save/error states.
- [x] **TC3 Public trust page** — hero, badges, sections, documents, subprocessors, language switch, 404/unpublished state.

---

## 12. Admin

- [x] **AD1 General** — organisation name, support email, default language, save/error.
- [x] **AD2 Appearance** — logo, primary/secondary colours, radius, page width, reset, save/error.
- [x] **AD3 Email** — SMTP fields, test email, template tabs/list, editor, preview, save/error.
- [x] **AD4 Email tracking** — retention setting, log table, filters, pagination, empty state.
- [x] **AD5 Scoring** — risk weights, RAG thresholds, save/error.
- [x] **AD6 Scheduling** — scheduler toggle/status, reminders, escalation, default due date, board pack recipients/frequency/send day, save/error. (Recurrence is legacy/read-only and not configurable.)
- [x] **AD7 Storage** — provider selection, local/S3/Azure fields, test connection, save/error.
- [x] **AD8 Users** — header/new user, search, staff table, avatars, status, edit sheet, action menu, disable/delete confirmations, empty state.
- [x] **AD9 Roles** — header/new role, search, roles table, locked/system/custom, permissions summary, edit/duplicate/delete, empty state.
- [x] **AD10 Sign-in** — SSO provider forms, local auth, break-glass, login rate limit, auto-logout, save/error.
- [x] **AD11 Rate limits** — portal page loads/uploads/submissions/comments/password attempts, password reset, break-glass, save/error. (Login rate limit and auto-logout are on Sign-in.)
- [x] **AD12 API** — key list, create key, permissions, copy, revoke/delete, empty state.
- [x] **AD13 Webhooks** — endpoint list, create/edit, events, deliveries, delete, empty state.
- [x] **AD14 Audit** — filters, log table, actors/entities, pagination, retention, export, empty state.
- [x] **AD15 Health** — service/status cards, update check, scheduler/storage/database status.

---

## 13. Public and documentation

- [x] **P1 Vendor portal** — invalid/expired link states, questionnaire, section navigation, autosave, evidence upload, review clarification, submitted/completed state.
- [x] **P2 Trust page** — see TC3.
- [x] **P3 Swagger docs** — `/docs` shell, Swagger UI, page width, dark mode.
- [x] **P4 Style guide** — `/style-guide`; current reference.
- [x] **P5 Root/public landing** — `/` redirect behaviour; confirm no visual surface.

---

## 14. Page log

| Page | Commit | Peer review notes |
| --- | --- | --- |
| G11 Style guide | `3c36aa9` | Live guide + markdown reference added; later updated for the fixed RAG palette and badge/card tones. |
| G1 Internal shell | no code change | Peer-reviewed: sidebar/logo/nav groups, admin nav, topbar, admin update button, theme toggle, user menu, command palette, idle timer, scroll-to-top, page-width frame. |
| G2 Auth shell | `76a4814` | Peer-reviewed: brand/logo panel, locale switch, centered max-width layout, form states. |
| G3 Shared composites | `0f2de26`, `aa17073` | Peer-reviewed and documented: `PageHeader`, `SectionCard` (optional `header` slot + anchor `id`), `SettingsSection`, `StatCard`, `FilterBar`, `DataTableShell`, `EmptyState`, `Pagination`. Pagination gained a summary override; EmptyState description is optional. |
| G4 Status and RAG | `e2b7c32`, `e650073`, `aa17073` | Fixed four-colour RAG for risk/severity/tier; semantic status tokens for chrome; shared assessment/template status badges. Small tinted labels use darker `*-text` tokens for AA contrast; bars use the base RAG values. |
| G5 Tables | `aa17073` | Sortable headers, filters, responsive column hiding, row links, range pagination, and empty states preserved. Audit and email-tracking now use the shared filter/pagination/empty-state composites. |
| G6 Forms | across page commits | Labels, validation, pending states, sheet editors, and confirm dialogs checked on every form page. |
| G7 Feedback and states | no code change | Toasts, skeletons, empty/filtered-empty states, and route error boundaries reviewed. |
| G8 i18n/RTL | `950f7fa`, `636a057`, `aa17073` | New assessment/roles/users/dashboard keys were added across all 12 catalogs; key parity test passes. Compare tables, severity accents, review threads, auth controls, sidebar/menu affordances and scroll-to-top now use logical properties. |
| G9 Accessibility | `aa17073` | Added/checked labels for builder inputs, MDEditor help, review/comment controls, bulk finding checkboxes, shared-responsibility checkbox and comboboxes. Fixed the hidden required combobox submit trap and decorative icon labelling. |
| G10 Documentation | `0f2de26`, `c22a9d4`, `0a3cd19`, `1253ccf` | `STYLEGUIDE.md` kept aligned with the live `/style-guide` through Batches 1–4 and finalization (contrast text tokens, status/finding badges, Pagination, RouteError, KPI samples, InfoCallout, EmptyState icons, mockup alignment); user docs and root MDs aligned in the documentation phase. |
| Branch audit | `3574c7c`, `8abc7ef`, `aa17073`, `64809b4`, `e2b8f53` | Full-branch peer review found and fixed remaining leaf-component cards (dashboard charts, timeline, radar, customer-responsibility), non-semantic certification/responsibility/finding status styles, inaccessible tinted-text contrast, ad-hoc audit/email filters and pagination, missing question-form frames, RTL/physical-property gaps, unhelpful combobox validation, loading-skeleton mismatches, the completed-assessment send-back no-op, raw comparison tables, and several label/a11y gaps. |
| Action icons and toasts | `41b2cf6`, `cc19a53`, `a49f887`, `d9f351d` | Added the shared leading-icon vocabulary to page actions, filters and save buttons; filter buttons now use outline + `SlidersHorizontal`. Rebuilt the Sonner toast as a larger rounded card with a high-contrast success/error surface and semantic icon. Added button and toast examples to `/style-guide` and `STYLEGUIDE.md`, with a style-guide e2e assertion for the new controls and toasts. Follow-up covered retention, SSO, API settings and email-template saves. |
| Admin log table refresh | `1df0d8f`, `130fbe8`, `2e370ac` | Moved audit and email-log retention to the bottom of their pages. Filter, page-size and pagination changes now call permission-checked server actions and update only the table/summary, preserving scroll and page chrome; URL state is kept in sync without a document reload. Extracted `hooks/use-server-table.ts` (stale-response guard, pending state, URL sync, server-refresh adoption) and refactored both pages onto it; load failures surface through `useErrorToast` instead of failing silently. Added an e2e guard asserting manual filter submits, page-size changes and paging never reload the document. |
| RAG palette | `e2b7c32`, `e650073` | Fixed four-colour semantics; removed RAG pickers; aligned status, tier, severity, charts, cards. |
| C1 Dashboard | `29d5e53`, `8abc7ef` | Peer-reviewed: header/actions, distinct stat tones, fixed RAG chart colours, attention rail, highest-risk rows, loading/empty states. Replaced the outline tier badge with `VendorTierBadge`, moved generic totals to neutral, and moved charts/timeline onto `SectionCard`. |
| V1 Vendors list | `1f8b92a`, `efb3be1`, `dc0531b`, `c3c4360`, `0b56985` | Peer-reviewed: header actions/RBAC, filters, view toggle, cards, table, empty/filtered-empty. Fixed the table header/body responsive mismatch, replaced the outline tier badge in table view, mapped severity dots to all four RAG colours, and added range pagination. Targeted vendors/RBAC/visual tests passed. Cards and rows now share one controller: filters, column sort, clear, page size and pagination refresh in place; the export reads the live URL (current page is resolved server-side), `back=` links follow the applied filters, page and page size, and the last-assessed date is pinned to UTC. Row mapping and page-size resolution are unit-tested. |
| AS1 Assessments list | `950f7fa`, `b0a1f6b`, `aa17073`, `79b7187`, `c73a68d`, `a668188`, `c3c4360`, `0b56985` | Peer-reviewed: header/export/new RBAC, global cards and tones, scope/filters/sort, status/progress/score/due cells, responsive table, range pagination, empty/filtered-empty. The overview cards, scope filters, progress query and CSV export are branch work, not a no-code review. Scope, filter, sort, page-size and pagination changes now refresh only the list through `useServerTable`; the export reads the live URL, and `back=` links follow the applied filters, page and page size. Row mapping and page-size resolution are unit-tested; same-route navigation, vendor-scope clearing and refresh retention are e2e-guarded. |
| AS2 New assessment | `b0a1f6b`, `aa17073` | Peer-reviewed: breadcrumbs, header, `SettingsSection`, shared form with vendor/template/reviewer fields, validation, default reviewer, cancel. Fixed the hidden required combobox trap and self-assessment label association. |
| AS3 Assessment detail | `4bb895c` | Peer-reviewed: header/status/actions/RBAC, draft send and settings, portal link states, score, findings with severity/status/controls, response review filters, evidence, comments, finalise/reopen, empty states. Switched the header to `AssessmentStatusBadge`, replaced every card shell with `SectionCard`, and aligned the draft editor. i18n new/detail tests passed. |
| T1 Templates list | `c0233ed` | Peer-reviewed: header action order/RBAC, empty state, list cards. Replaced the bare `CardHeader` shell with `SectionCard`, moved Published to the soft success status colour, kept version as an outline badge, and checked dark/RTL. i18n templates test passed. |
| T2 New template | no code change | Peer-reviewed: breadcrumbs, header, `SettingsSection`, form fields, validation, cancel. i18n templates/new test passed. |
| T3 Import template | `65cbd18` | Peer-reviewed: breadcrumbs, header, RBAC, stepper, JSON preview table, summary chips, parse/import errors. Wrapped the form in `SettingsSection`, extracted a shared `downloadText` helper for JSON, and removed the bare card. i18n template-import test passed. |
| T4 Template builder | `fd85c61` | Peer-reviewed: header/actions/RBAC, version chain, details form, read-only state, jump nav, section/question add/edit/move/delete, publish/unpublish, preview/export, empty states. Replaced card shells with `SectionCard`, added a `header` slot for editable section headers, and switched status chips to `TemplateStatusBadge`. i18n builder test passed. |
| T5 Template preview | `33e9767` | Peer-reviewed: breadcrumbs, header/version, read-only sections/questions, help text, conditional summaries, empty states. Moved preview section cards to `SectionCard`. i18n builder/preview test passed. |
| T6 New question | `aa17073` | Peer-reviewed: breadcrumbs, header, shared `QuestionForm`, type/risk/options/control mapping/conditional logic, cancel. Wrapped the form in `SectionCard` and associated the MDEditor help field. |
| T7 Edit question | `aa17073` | Peer-reviewed: breadcrumbs, header, prefilled shared form, existing controls/conditions, save/delete/cancel. Wrapped the form in `SectionCard`. |
| F1 Frameworks list | `c755018` | Peer-reviewed: header action gating, empty/error states, cards, delete confirmation. Replaced the bare card shell with `SectionCard`, made title/description links, moved the version to the header action, and styled delete as a destructive trigger. i18n frameworks/gaps/import test passed. |
| F2 Import framework | `14bd006` | Peer-reviewed: breadcrumbs, header, RBAC, stepper, file input, parsed-preview table, error state. Wrapped the form in `SettingsSection` and reused the shared CSV download helper. i18n frameworks/gaps/import test passed. |
| F3 Framework gaps | `a62416b` | Peer-reviewed: empty state, per-framework cards, coverage badge, unmapped links. Replaced bare card headers with `SectionCard` and removed a physical margin. i18n frameworks/gaps/import test passed. |
| F4 Framework detail | `79dcd4e` | Peer-reviewed: breadcrumbs, header/RBAC, sticky search, domain groups, control links, shared-responsibility toggle, empty state. Moved the version into the shared secondary badge. i18n frameworks test and the viewer RBAC spec passed. |
| F5 Control detail | `07bf37e` | Peer-reviewed: header/code badge, guidance, mapped templates/questions, empty state. Replaced bare card shells with `SectionCard` and switched mapped-template status to the shared `TemplateStatusBadge`. i18n frameworks test passed. |
| V2 New vendor | no code change | Peer-reviewed: breadcrumbs, header, `SettingsSection` frame, shared `VendorForm`, validation and cancel paths. Covered by the shared entity-frame visual test. |
| V3 Import vendors | `f9fba4a` | Peer-reviewed: breadcrumbs, header, RBAC, stepper, file input, preview table, error state. Wrapped the form in `SettingsSection`, reused the shared CSV download helper, and labelled the download icon. i18n and settings-hardening import tests passed. |
| V4 Bulk send | `493bd24` | Peer-reviewed: three-step stepper, template/reviewer/password fields, vendor filter/select-all, review list, result states. Replaced the outline tier badge with `VendorTierBadge`. i18n workspace test passed. |
| V5 Vendor compare | `4e3ba74`, `e2b8f53` | Peer-reviewed: vendor selection form, not-enough states, score cards, comparison table, changed/compliance markers. Moved cards to `SectionCard`, made the grid responsive, adopted shared `Table` primitives, and added breadcrumbs/description to the assessment-empty branch. |
| V6 Vendor detail | `ca150d1`, `aa17073` | Peer-reviewed: header/actions/RBAC, tier and score, overview, risk profile, certifications, customer responsibility, compliance, findings, assessments, activity, empty states, loading/error. Switched assessment rows to `AssessmentStatusBadge`, trend chips to semantic tints, and customer-responsibility cards/statuses to shared semantic components. |
| V7 Edit vendor | no code change | Peer-reviewed: breadcrumbs, header, `SettingsSection`, shared form with prefilled defaults, attachments, save/cancel. Covered by the shared entity-frame and profile-vendor-edit specs. |
| V8 New assessment for vendor | no code change | Peer-reviewed: breadcrumbs, header, `SettingsSection`, shared new-assessment form, cancel path. Covered by the i18n workspace spec. |
| V9 Vendor framework detail | no code change | Peer-reviewed: breadcrumbs/return tab, header/report action, radar, domain groups, RAG dots, percentages, empty state. |
| V10 Vendor comparison detail | `a0d29a3`, `e2b8f53` | Peer-reviewed: comparison header, assessment columns, compliance markers. Wrapped the table in `SectionCard`, aligned the changed-row tint, adopted shared `Table` primitives, and added the no-selection empty state. |
| C2 No access | no code change | Peer-reviewed: guarded page, title/description explaining the permission state, shell sign-out available. |
| C3 Settings redirect | no code change | Peer-reviewed: legacy `/settings` redirects to the matching admin section and forwards query params; no visual surface. |
| C4 Root redirect | no code change | Peer-reviewed: signed-out to login, signed-in to the first accessible landing; no visual surface. |
| C5 Profile | `5a19a86` | Peer-reviewed: header, account fields, SSO read-only email, password section, pending/error states, save. Replaced both card shells with `SectionCard`. i18n workspace test passed. |
| C6 Admin landing | no code change | Peer-reviewed: redirects to the first accessible admin section or the user landing; no visual surface. |
| R1 Risk register | `4d5dcc3`, `79b7187`, `a668188` | Peer-reviewed: header, stat tones, filters, finding/ responsibility views, pagination, empty states, RBAC. Moved risk-accepted to neutral, added range pagination, wrapped responsibility rows in `SectionCard`, and moved finding cards to the shared shell. i18n and viewer RBAC tests passed. Filters, sort, pagination and the responsibility mode now refresh in place; bulk selection is limited to visible findings and clears after a successful update. |
| S1 Self-assessment list | `94fe28a` | Peer-reviewed: header/start action, rows, template/date, score, empty state. Switched the status chip to `AssessmentStatusBadge`. i18n self-assessment test passed. |
| S2 New self-assessment | no code change | Peer-reviewed: breadcrumbs, header, `SettingsSection`, shared form, template list, not-found guard. i18n self-assessment test passed. |
| TC1 Trust Center manager | `e007cf1` | Peer-reviewed: header/public link, disabled banner, badges/documents/subprocessors/sections managers, empty states, sheet editors, delete confirmations. Replaced all four card shells with `SectionCard` and moved add actions into the header. Trust-center suite passed. |
| TC2 Admin trust center settings | `e01809c` | `/admin/trust-center` now redirects to `/trust-center?tab=settings`; settings live in the unified workspace with enable toggle, intro, contact email, invite flag, rate limits and save state. Batch 2 also made all four content types default to draft and added badge issued/expiry dates. |
| TC3 Public trust page | `1f78024`, `52e5085`, `aa17073` | Re-reviewed after the initial pass missed the page-level styling: moved badges, documents, subprocessors and markdown sections into `SectionCard`s, used 24px body padding, `text-2xl` hero and `text-base` section titles, 24px region gaps, semantic links and a shared table with header scopes. Trust-center and i18n tests passed. |
| AD1 General | no code change | Peer-reviewed: header, `SettingsSection`, organisation/support/locale fields, save/error. i18n admin test passed. |
| AD2 Appearance | `aa17073` | Peer-reviewed: header, logo upload/reset, primary/secondary colours, radius, page width, save/error; RAG pickers removed earlier. Fixed the logo-removal confirmation so cancelling no longer queues a deletion. |
| AD3 Email | no code change | Peer-reviewed: SMTP fields, test send, template list/editor/preview, save/error. i18n admin test passed. |
| AD4 Email tracking | `a32c730`, `aa17073`, `1df0d8f` | Peer-reviewed: retention form, log table, filters, pagination, retry, empty state. Adopted `FilterBar`/`FilterField`, shared `Pagination` with a custom summary, `EmptyState`, semantic SENT/FAILED text tokens and preserved filter defaults. Retention sits below the table; filter/page changes update only the table via a permission-checked server action. |
| AD5 Scoring | no code change | Peer-reviewed: risk weights, RAG thresholds, no exclude-N/A control, save/error. settings-hardening scoring test passed. |
| AD6 Scheduling | no code change | Peer-reviewed: scheduler toggle/status, reminder/escalation cadence, default due date, board pack recipients/frequency/send day, save/error. Recurrence is legacy/read-only (no UI control). i18n admin test passed. |
| AD7 Storage | no code change | Peer-reviewed: provider selection, local/S3/Azure fields, test connection, save/error, secrets never sent to the browser. settings-hardening storage test passed. |
| AD8 Users | `73246bf`, `a6d4bf7`, `aa17073` | Peer-reviewed: header/new user, search, staff table, avatars, status, edit sheet, action menu, disable/delete confirmations, empty state. The staff table/action menu are branch work; avatar tints now use accessible text tokens. |
| AD9 Roles | `636a057`, `91661f3`, `aa17073` | Peer-reviewed: redesigned header/new role, search, system/locked/custom rows, permission summary, edit/duplicate/delete, empty state. The roles redesign is branch work; avatar and role tints now use accessible text tokens. |
| AD10 Sign-in | no code change | Peer-reviewed: SSO provider forms, local auth, break-glass, login rate limit, auto-logout, save/error. i18n admin test passed. |
| AD11 Rate limits | no code change | Peer-reviewed: portal page-load/upload/submission/comment/password limits, password reset, break-glass, save/error. Login rate limit and auto-logout live on Sign-in. i18n admin and retention persistence tests passed. |
| AD12 API | no code change | Peer-reviewed: key list, create key, permission scoping, copy, revoke/delete, empty state. i18n admin test passed. |
| AD13 Webhooks | `a32c730` | Peer-reviewed: endpoint list, create/edit, event chips, deliveries, delete, empty state. Active endpoints now use the soft success tint. i18n admin and webhook hardening tests passed. |
| AD14 Audit | `aa17073`, `1df0d8f`, `1642492`, `463ecdf`, `c11b621`, `ecb1f9d` | Peer-reviewed: adopted `FilterBar`/`FilterField`, shared `Pagination` with the existing page summary, `EmptyState`, preserved filter defaults and a consistent table frame. Retention sits below the table; filter/page changes update only the table via a permission-checked server action. The entity cell is split into Entity, Details and Client columns; one shared builder (`lib/audit-meta.ts`) produces both CSVs from the same six columns and formatter — the current-page export in the UI language, `/api/v1/audit?format=csv` in English with quotes matching the wire format. |
| AD15 Health | `c8b777f` | Peer-reviewed: application, update and database sections, update check/toggle, status badges. Replaced card shells with `SectionCard` and used semantic success/destructive status tints; health test passed. |
| A1 Login | `76a4814` | Peer-reviewed: brand/org header, locale switch, credential form, SSO divider/buttons, break-glass, reset link, errors. Moved to `SectionCard` and replaced the duplicate organisation title with “Sign in”. Auth locale tests passed. |
| A2 First-run setup | `76a4814` | Peer-reviewed: redirect guard, organisation/admin form, validation, success redirect. Moved to `SectionCard`. Build and auth tests passed. |
| A3 Forgot password | `76a4814` | Peer-reviewed: redirect guard, email form, sent/error states, language switch, back link. Moved to `SectionCard`. Auth locale tests passed. |
| A4 Reset password | `76a4814` | Peer-reviewed: missing/expired token states, new-password form, user context, success/sign-in return. Moved all three states to `SectionCard`. Auth locale tests passed. |
| P1 Vendor portal | `1f78024`, `52e5085`, `6df05dc`, `aa17073` | Re-reviewed after the initial pass missed the end-state styling: grouped submitted answers into `SectionCard`s by section, added semantic review-outcome badges, styled the review step with a card and divided rows, moved each questionnaire section into one flush `SectionCard` with divided question rows instead of per-question cards, attached the submit action to the final section/review panel, restored the primary submit action, and replaced the raw error-button. Header remains deliberately public (no internal `PageHeader` chrome). Portal, password, advanced and i18n tests passed. |
| P2 Trust page | see TC3 | Covered by the public trust page review. |
| P3 Swagger docs | no code change | Peer-reviewed: permission guard, full-viewport Swagger UI, CDN load/error states, no page-level overflow. The standalone shell intentionally has no app chrome. |
| P4 Style guide | `3c36aa9`, `c22a9d4`, `0a3cd19`, `1253ccf` | Current reference: live `/style-guide` and `STYLEGUIDE.md` finalized with contrast text tokens, TemplateStatusBadge, Pagination, real RouteError demo, finding/severity badges, coverage freshness bars, string/Score KPI samples, InfoCallout tones, EmptyState icon variants, edit/reopen/PDF/external buttons, mockup RAG/token alignment, and expanded interaction e2e coverage. |
| P5 Root/public landing | no code change | Peer-reviewed: `/` redirects to login or the first accessible page; no visual surface. |
| Batch 1 Colour contract | `156b4a6`, `6d094f8`, `b30439b`, `058ec20`, `0425a6a`, `b7d8209` | Locked the three-family contract (fixed RAG data only, semantic workflow/feedback/actions, neutral metadata) across tokens, statuses, review badges/legends, charts, PDFs, compare/portal/risk/vendor/dashboard surfaces and mockups. |
| Batch 2 Trust Center contract | `e01809c`, `aa01a5e` | New Trust Center badges/documents/subprocessors/sections default to draft; badge issued/expiry dates are preserved/cleared and shown publicly; FormField inline errors; managers adopt shared EmptyState/buttons; legacy `/admin/trust-center` redirect retained; unused shell key removed from all 12 catalogs. |
| Batch 3 Systemic alignment | `866743d`, `871ecef` | Shared `Link`, `MarkdownContent`, `RouteError`, `PageSkeleton` presets and focus treatment; FormField/a11y/Combobox updates; skeleton `aria-hidden`; EmptyState icons; StatCard string KPI + ScoreStatCard; public/auth/profile/style-guide alignment; ControlMultiSelect hidden-selection persistence fix. |
| Batch 4 Area polish | `4daec4c`, `dd76944` | Removed fabricated responsibility progress bars in the risk register; fixed vendor compare zebra/changed-row tints; adopted compact EmptyState on Dashboard/Portfolio cards; frameworks/admin/breadcrumb/shared-responsibility direction and label polish. |
| Style guide finalization | `c22a9d4`, `0a3cd19`, `1253ccf` | Live page contrast text tokens, TemplateStatusBadge, Pagination, real RouteError demo, finding/severity, coverage freshness, string KPI/ScoreStatCard, InfoCallout tones and EmptyState icon variants; STYLEGUIDE inventory/precision; mockup RAG contract and semantic token alignment; expanded interaction e2e. |

---

## 15. Current status

- Completed: G1–G11 shared work; A1–A4 Authentication; C1–C6 Core workspace; V1–V10 Vendors; AS1–AS3 Assessments; T1–T7 Templates; F1–F5 Frameworks; R1 Risk register; S1–S2 Self-assessment; TC1–TC3 Trust Center; AD1–AD15 Admin; P1–P5 Public and documentation; UI refresh Batches 1–4; style-guide finalization.
- In progress: none.
- Next: ongoing maintenance; update this log if a new page or batch is added.

### Final verification

- `npm run precheck` — typecheck clean, lint 0 errors (10 pre-existing warnings), Prettier clean.
- `npm run test` — 141 files, 1023 tests passed.
- `npm run build` — production build and standalone asset copy passed.
- `npx playwright test` — 168 passed, 1 skipped (review-flow intentional), including admin, vendor, assessment, risk-register, template, portal, trust-center, style-guide (including interaction coverage) and in-place list suites.
- Working tree clean; the branch is pushed and CI-ready.

### Follow-up audit

After the trust/portal remediation, a second full-branch review found and resolved additional leaf-level misses:

- **Dashboard/leaf components** — dashboard charts, assessment timeline, compliance radar and customer-responsibility checklist still used `Card`; all now use `SectionCard` (including the checklist progress bar fix).
- **Status semantics** — finding, certification, customer-responsibility, review-decision, webhook and email statuses were normalised to semantic tokens; RAG is limited to scores, compliance, severity, risk, and coverage freshness; workflow status/progress uses semantic tokens and metadata stays neutral.
- **Contrast** — small tinted labels use the `*-text` tokens (`--primary-text`, `--success-text`, `--warning-text`, `--info-text`, `--destructive-text`, `--rag-*-text`) while bars and accents keep the fixed RAG values.
- **Admin filters** — audit and email tracking now use `FilterBar`/`FilterField`, shared `Pagination` and `EmptyState`, with preserved filter defaults.
- **Question forms** — new/edit question pages now wrap `QuestionForm` in `SectionCard`, with builder and MDEditor labels associated.
- **RTL/a11y** — audit/email filters, compare tables, review threads, dropdown/select controls, auth controls, sidebar/table affordances and the vendor timeline use logical properties; labels, checkboxes and decorative icons were tightened.
- **State handling** — fixed the hidden required combobox submit trap, the completed-assessment “send back” no-op, the logo-remove confirmation mutation, and the mismatched loading skeletons.
- **RBAC** — vendor comparison now requires assessment view, and vendor-list/finding/compare affordances are hidden when that permission is absent.
- **Docs** — appearance docs and `STYLEGUIDE.md` now describe semantic status/expiry colours and the accessible text-token treatment.
- **Server tables** — audit, email tracking, the assessments list, the risk register and the vendors list refresh in place through `hooks/use-server-table.ts`; retention panels sit below their tables, and `STYLEGUIDE.md` documents the pattern.
- **CSV encoding** — every CSV producer (UI downloads, audit/assessments/vendors API exports, import templates) emits a UTF-8 BOM so Excel and Sheets decode `—`/`→` correctly, and the importer strips a leading BOM. OpenAPI and the vendor guide document it (`ecb1f9d`).
- **List review (second pass)** — the controller re-adopts the server's filters after a same-route navigation or refresh and composes rapid interactions from the latest requested filters; the four lists share `replaceFilterQuery` for URL writes, and the risk-register loader validates status/severity before querying. E2E guards cover same-route resets, vendor-scope clearing and filter retention across a router refresh.

Remaining deliberate exceptions: the public trust/portal reading width, the profile/preview reading widths, the style-guide’s deliberate `Card` showcase, the standalone Swagger UI, PDF/email renderers, and the English-only `global-error.tsx`.

The list is the source of truth. A page is only complete when the peer-review note, verification, and
commit are recorded above.
