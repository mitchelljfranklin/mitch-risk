# Email Configuration

Mitch‑Risk sends email notifications (assessment invitations, reminders, escalations, password resets) via **Nodemailer over SMTP**. Any standard SMTP relay works — SendGrid, Mailgun, AWS SES, or your organisation's mail server.

Configuration is in-app under **Admin → Email** (requires **Security: manage** permission). Email subject and body copy lives on its own **Admin → Templates** page.

## Setup

1. Go to **Admin → Email**
2. Enter your SMTP credentials:
   - **SMTP Host** — your relay's hostname (e.g. `smtp.sendgrid.net`)
   - **SMTP Port** — typically 587 (TLS) or 465 (SSL). Defaults to 587
   - **SMTP User** — authentication username
   - **SMTP Password** — password or API key (encrypted at rest with AES-256-GCM)
   - **From Address** — email address that sends notifications
   - **From Name** — display name (e.g. "Mitch‑Risk")
3. Click **Save** to store the SMTP settings
4. In **Test delivery**, enter a recipient address and click **Send test** to verify delivery using the saved SMTP settings (save any changes first)

The page shows whether SMTP is configured and warns when no SMTP host is saved or when `APP_URL` points at a loopback address (emails embed absolute links derived from `APP_URL`, so loopback links arrive broken for recipients). Header actions and the **What uses email** panel link to **Admin → Templates** and **Admin → Email tracking** (tracking requires **Settings: manage**).

## Email templates

All email subjects and bodies are customisable under **Admin → Templates**. The page lists templates grouped by **Assessments** and **Notifications**; select one to edit its subject and Markdown body. Each template shows only the tokens it actually receives, and clicking a token inserts it into the subject or body at the cursor. The live sample preview renders your current edits with the real organization name and sample values; **Preview** opens the rendered HTML email.

Changes are saved per template. Use **Reset to default** to restore the selected template's subject and body to the built-in default. When an email is sent, the Markdown body is automatically converted to styled HTML - vendors and reviewers receive properly formatted emails. Tokens work in both subjects and bodies:

```
{{vendorName}}, {{assessmentTitle}}, {{portalUrl}}, {{dueDate}},
{{reviewerName}}, {{assessmentUrl}}, {{message}}, {{appName}},
{{resetUrl}}, {{expiresIn}}, {{expiresDate}}, {{itemName}}, {{vendorUrl}},
{{portalPassword}}
```

| Template type | Group | Trigger |
|---|---|---|
| **Invite** | Assessments | Assessment sent to vendor |
| **Invite (password)** | Assessments | Password-protected assessment sent |
| **Reminder** | Assessments | Cron: due in N days (configurable offsets) |
| **Escalation** | Assessments | Cron: overdue at or past threshold |
| **Submission** | Assessments | Vendor submits assessment |
| **Clarification** | Assessments | Reviewer requests more info from vendor |
| **Reset** | Notifications | Staff user requests password reset |
| **Expiry** | Notifications | Cron: certification or contract expiring |

**Send a sample email** delivers the selected saved template to a recipient through the configured SMTP using real organization details and sample token values, and records it in the email log. Save edits before sending a sample.

The scheduled **portfolio board pack** email and PDF attachment are generated from localized built-in text and are not editable on the Templates page; configure recipients and schedule under Admin → Scheduling.

## Email logging

Every sent email creates a log entry with type, recipient, subject, and status (SENT / FAILED / RETRYING). Failed sends include the error message, and RETRYING marks an in-progress or stale retry claim that can be retried again after a restart. View logs under **Admin → Email tracking**. Failed or stale retrying test, invite, reminder, escalation, submission, and clarification emails can be retried from the tracking page; password-protected invites (`INVITE-PASSWORD`), single-use `RESET` links, and `EXPIRY` notices are not retryable there. Clarification retries also update the send-back failure status so the failed recipients are not resent twice. Scheduled reminders, expiry notices, and board packs reserve their dedupe log entry before SMTP so a failed post-send status update cannot cause duplicate delivery on the next tick.

Logs are pruned automatically by the cron job (default: 14 day retention, configurable under Admin → Email tracking).

## Provider examples

**SendGrid:**
```
SMTP Host: smtp.sendgrid.net
Port: 587
User: apikey
Password: SG.your-sendgrid-api-key
```

**Mailgun:**
```
SMTP Host: smtp.mailgun.org
Port: 587
User: postmaster@yourdomain.com
Password: your-mailgun-smtp-password
```

**AWS SES:**
```
Port: 587
Use STARTTLS. Requires IAM credentials with ses:SendRawEmail permission.
```

## Security

- SMTP password is AES-256-GCM encrypted in the database — never returned to the client
- The password field shows only whether a password is configured (boolean), not the actual value
- If `APP_ENCRYPTION_KEY` is rotated, the old password becomes undecryptable and SMTP silently stops working (logged with a warning, doesn't crash the app)
