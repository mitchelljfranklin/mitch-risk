# RBAC & Roles

Mitch‑Risk uses **permission-based** access control, not "is authenticated" gating. Three system roles are built in, and admins can create custom roles with any combination of the 24 fine-grained permissions.

## Permission Catalog (24 Permissions)

### Vendors (4)

| Permission Key | Description |
|---------------|-------------|
| `vendors:view` | View vendor list and vendor detail pages |
| `vendors:create` | Create new vendors (including CSV import) |
| `vendors:edit` | Edit vendor profiles, certifications, and attachments |
| `vendors:delete` | Delete vendors (cascades to assessments and files) |

### Assessments (5)

| Permission Key | Description |
|---------------|-------------|
| `assessments:view` | View assessment list and assessment detail |
| `assessments:create` | Create and send assessments to vendors |
| `assessments:edit` | Edit assessment settings, manage tokens and links |
| `assessments:review` | Review responses, approve/clarify, finalize assessments |
| `assessments:delete` | Delete assessments (cascades to files) |

### Templates (4)

| Permission Key | Description |
|---------------|-------------|
| `templates:view` | View template list and template detail |
| `templates:create` | Create new templates |
| `templates:edit` | Edit templates, publish/unpublish, version |
| `templates:delete` | Delete templates |

### Frameworks (3)

| Permission Key | Description |
|---------------|-------------|
| `frameworks:view` | View framework list and framework detail with controls |
| `frameworks:edit` | Import and edit frameworks |
| `frameworks:delete` | Delete frameworks and all associated controls |

### Profile (1)

| Permission Key | Description |
|---------------|-------------|
| `profile:view` | View and edit own profile, password, and preferences |

### Administration (6)

| Permission Key | Description |
|---------------|-------------|
| `audit:view` | View audit log and email notification log |
| `users:manage` | Create, disable, enable, delete users; change roles |
| `roles:manage` | Create, edit, delete, duplicate roles |
| `settings:manage` | Manage all in-app settings (email, scoring, branding, storage, etc.) |
| `api:manage` | Create, revoke, enable, delete API keys |
| `webhooks:manage` | Create, edit, enable, delete webhook endpoints |

## Default System Roles

| Role | Permissions | Who It's For |
|------|:----------:|--------------|
| **Admin** | 24 (all) | Full platform control. Locked — cannot be deleted or edited. |
| **Reviewer** | 17 | Staff who manage vendors and assessments. Cannot manage users, roles, settings, API, or view audit. |
| **Viewer** | 5 | Read-only: `vendors:view`, `assessments:view`, `templates:view`, `frameworks:view`, `profile:view` |

System roles are seeded on first run and cannot be deleted. The Admin role cannot be modified.

## Custom Roles

Admins can create custom roles in **Admin → Roles**:

1. Click **Create Role**.
2. Name the role and write a description.
3. Select the permissions to grant.
4. Assign the role to any user.

Custom roles can have any subset of the 24 permissions. Use them to create role profiles like "Auditor" (audit + view only), "Vendor Manager" (vendors + assessments + templates), or "API-only" (just the relevant API permission set).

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
| Manage API keys | Yes | No | No |
| Manage webhooks | Yes | No | No |
| View/edit own profile | Yes | Yes | Yes |
