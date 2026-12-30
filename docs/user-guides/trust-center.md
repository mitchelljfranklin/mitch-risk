# Trust Center

The Trust Center is a public page at `/trust` where your organisation publishes its security posture: compliance badges, security documents, subprocessors and narrative sections. Vendors and partners can view it without a login — send them the link, or let invite emails point at it.

## Enabling the Trust Center

1. Open **Manage → Trust Center** in the sidebar and select the **Settings** tab.
2. Tick **Enable the trust center** and save.

While disabled, `/trust` returns a not-found message and nothing is served publicly. The legacy `/admin/trust-center` URL redirects to `/trust-center?tab=settings`, and the duplicate Admin sidebar entry has been removed so content and settings live in one workspace.

## Curating content

Open **Manage → Trust Center** in the sidebar. Four blocks are available; new items start as drafts (unpublished) until you tick **Published**, so you can prepare content and publish when ready. Unpublished items never appear on the public page.

Every manager item also has **chevron up/down buttons** to reorder items — the order is saved immediately and reflected on the public page.

### Compliance badges

Certification tiles such as SOC 2, ISO 27001 or GDPR. Each badge has:

- **Title and issuer** — shown on the tile
- **Description** — optional supporting text
- **Badge image** — PNG, JPG, GIF or WebP (max 2 MB, SVG not allowed)
- **Verification URL** — optional link to an auditor listing or certificate
- **Issued and expiry dates** — optional dates shown on the badge tile; expired or soon-to-expire badges are also labelled on the public page

### Security documents

Upload PDF, PNG, JPG, DOCX or XLSX files (max 20 MB) for public download — policies, security reports, DPAs, penetration test summaries. Re-uploading replaces the file; deleting a document removes the file from storage.

### Subprocessors

The standard name / purpose / data-location table. Optionally link each subprocessor's website. Each subprocessor can also have a **logo** — either upload an image (PNG, JPG, GIF, WebP, max 2 MB) or paste an image URL, which is downloaded and stored with the other trust center files. The public page never loads external hosts.

### Custom sections

Free markdown blocks for anything the structured types don't cover — an overview, an FAQ, disclosure commitments.

## Public page

Visit `/trust` (or click **View public page** in the manager). The page is branded with your logo and theme colours, has a light/dark theme selector, is rate-limited against abuse, and shows **only published** content. The **View public page** button is hidden while the Trust Center is disabled. Published badge and subprocessor images are served `private, no-store` (URLs are versioned when images change), so unpublishing or disabling the Trust Center takes effect immediately; draft previews remain private and uncached.

## Invite emails

Tick **Link to the trust center in vendor invite emails** and every assessment invite gains a footer line pointing at the page. The link is added when the email is sent — your stored templates are not modified.

## Rate limits

The public page loads and document downloads are rate-limited per IP (defaults: 30/min each; both adjustable in the Trust Center **Settings** tab). Public badge images and subprocessor logos use separate dedicated per-IP buckets (120/min each), and authenticated manager previews use their own 240/min bucket, so viewing badges, logos, or draft previews does not consume the document download quota or another image bucket. Public and manager images load lazily. All Trust Center settings are saved together with audit logging of changed key names.

## Multi-instance note

The enable/disable and rate-limit settings are per deployment. If you scale horizontally, content and settings are shared through the database, and public-page rate limits apply per instance.
