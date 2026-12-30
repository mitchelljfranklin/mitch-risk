# RBAC & Roles

Mitch‑Risk uses **permission-based** access control, not "is authenticated" gating. Three system roles are built in, and admins can create custom roles with any combination of the 25 fine-grained permissions.

## Permission Catalog (25 Permissions)

### Vendors (4)

| Permission Key | Description |
|---------------|-------------|
| `vendors:view` | View vendor list and vendor detail pages |
| `vendors:create` | Create new vendors (including CSV import) |
| `vendors:edit` | Edit vendor profiles, certifications, and attachments |
| `vendors:delete` | Delete vendors (cascades to assessments and files) |

Assessment-derived data on vendor detail and vendor framework views (scores, compliance summaries, framework heatmap, trends, assessment history and findings) requires `assessments:view` in addition to `vendors:view`. Roles with `vendors:view` only see the vendor profile, certifications, customer responsibilities, and their own compliance card. In the REST API, `GET /api/v1/dashboard` follows the documented dashboard contract: vendor-level score metrics require `vendors:view`, while finding and assessment-detail metrics require `assessments:view`.

### Assessments (5)

| Permission Key | Description |
|---------------|-------------|
| `assessments:view` | View assessment list and assessment detail |
| `assessments:create` | Create and send assessments to vendors |
| `assessments:edit` | Edit assessment settings, manage tokens and links |
| `assessments:review` | Review responses, approve/clarify, finalize assessments |
| `assessments:delete` | Delete assessments (cascades to files) |

Creating an assessment also requires `vendors:view`. Users without `assessments:view` can still create assessments, but the form confirms creation in place instead of navigating to the detail view.

Finding cards in the risk register display the vendor name as part of assessment-derived finding context. The findings API and risk-register report honour a `vendorId` filter with `assessments:view`. In the internal UI, vendor links, the vendor filter dropdown, vendor catalogues and the responsibility view still require `vendors:view`; without it the vendor name renders as plain text and the vendor filter is hidden.

### Templates (4)

| Permission Key | Description |
|---------------|-------------|
| `templates:view` | View template list and template detail |
| `templates:create` | Create new templates, duplicate templates, and create new versions |
| `templates:edit` | Edit templates and publish/unpublish them |
| `templates:delete` | Delete templates |

Question create/edit, duplicate, new version, and delete actions also require `templates:view` because they navigate back to template pages. Users with `templates:create` but not `templates:view` can still create and import templates, with in-page confirmation instead of navigation.

### Frameworks (3)

| Permission Key | Description |
|---------------|-------------|
| `frameworks:view` | View framework list and framework detail with controls |
| `frameworks:edit` | Import and edit frameworks, including shared-responsibility flags |
| `frameworks:delete` | Delete frameworks (when no control is mapped) and their controls |

### Administration (6)

| Permission Key | Description |
|---------------|-------------|
| `audit:view` | View the audit log (email tracking requires `settings:manage`) |
| `users:manage` | Create, disable, enable, delete users; change roles |
| `roles:manage` | Create, edit, delete, duplicate roles |
| `settings:manage` | Manage general in-app settings (general, appearance, email tracking, scoring, scheduling, storage, rate limits, health, updates, etc.) |
| `security:manage` | Manage account-security settings: SSO, sign-in security and break-glass, SMTP delivery, and email templates |
| `api:manage` | Enable API access and create, revoke, enable, delete API keys within your permission scope |

### Webhooks (1)

| Permission Key | Description |
|---------------|-------------|
| `webhooks:manage` | Create, enable, disable, delete webhook endpoints |

Webhook management also requires `vendors:view` and `assessments:view` because webhook payloads contain vendor and assessment data.

### Trust Center (1)

| Permission Key | Description |
|---------------|-------------|
| `trustcenter:manage` | Manage public Trust Center content and settings |

### Profile (1)

| Permission Key | Description |
|---------------|-------------|
| `profile:view` | View and edit own profile, password, and preferences |

## Default System Roles

| Role | Permissions | Who It's For |
|------|:----------:|--------------|
| **Admin** | 25 (all) | Full platform control. Locked — cannot be deleted or edited. |
| **Reviewer** | 17 | Staff who manage vendors, assessments, templates, and frameworks and review responses, plus own profile. Cannot manage users, roles, settings, security settings, API, webhooks, or Trust Center content, or view the audit log. |
| **Viewer** | 5 | Read-only: `vendors:view`, `assessments:view`, `templates:view`, `frameworks:view`, `profile:view` |

System roles are seeded on first run and cannot be deleted. The Admin role cannot be modified.

## Custom Roles

Admins can create custom roles in **Admin → Roles**:

1. Click **Create Role**.
2. Name the role and write a description.
3. Select the permissions to grant.
4. Assign the role to any user.

Custom roles can have any subset of the 25 permissions. Use them to create role profiles like "Auditor" (audit + view only), "Vendor Manager" (vendors + assessments + templates), or "API-only" (just the relevant API permission set). Grant `security:manage` only to roles that should be able to reconfigure authentication or mail delivery.

## Enforcement

Access control is enforced at every layer:

| Layer | Mechanism | Behavior |
|-------|-----------|----------|
| **Page access** | `requirePermission(key)` | Redirects to the first page the role can access |
| **Server actions** | `requirePermission(key)` at start of every action | Aborts before any write when denied |
| **API routes** | `authenticateRequest()` + permission check | Returns 401/403/429 JSON envelopes |
| **UI controls** | `hasPermission(user.permissions, key)` in JSX | Controls are **hidden**, not greyed out |
| **Sidebar nav** | Permission-filtered navigation items | User only sees sections they can access |
| **Admin sections** | Route and tab params sanitized against permissions | Hidden sections cannot be forced via URL |

> **Hide, don't disable.** A role without a permission simply does not see the control. A Viewer gets a clean read-only screen — no write buttons, no redirect-on-click traps.

> **Delegation is contained.** A user manager only sees roles whose permissions are within their own set, and a role manager only sees checkboxes for permissions they hold. Out-of-scope users and roles are read-only.

## Practical Examples

| Action | Admin | Reviewer | Viewer |
|--------|:-----:|:--------:|:------:|
| View vendor list | Yes | Yes | Yes |
| Create/import vendors | Yes | Yes | No |
| Edit vendor profiles | Yes | Yes | No |
| Delete vendors | Yes | Yes | No |
| View assessments | Yes | Yes | Yes |
| Send assessments | Yes | Yes | No |
| Review & finalize | Yes | Yes | No |
| Delete assessments | Yes | Yes | No |
| Create templates | Yes | Yes | No |
| Edit/publish templates | Yes | Yes | No |
| View frameworks | Yes | Yes | Yes |
| Edit/import frameworks | Yes | Yes | No |
| Delete frameworks | Yes | Yes | No |
| View audit log | Yes | No | No |
| Manage users | Yes | No | No |
| Manage roles | Yes | No | No |
| Manage settings | Yes | No | No |
| Manage security settings (SSO, SMTP) | Yes | No | No |
| Manage API keys | Yes | No | No |
| Manage webhooks | Yes | No | No |
| Manage Trust Center content/settings | Yes | No | No |
| View/edit own profile | Yes | Yes | Yes |
