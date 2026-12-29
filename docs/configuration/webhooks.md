# Webhooks

Webhooks let your external systems receive real-time event notifications from Mitch‑Risk. When an assessment is submitted, a finding is created, or a certification is about to expire, an HTTP POST is sent to your configured HTTPS endpoint (Generic deliveries send a JSON body with an HMAC-SHA256 signature; platform presets send their own message formats).

Configuration is under **Admin → Webhooks** and requires **Webhooks: manage** plus **Vendors: view** and **Assessments: view** permissions (Admin has all three by default) because webhook payloads contain vendor and assessment data.

## Platform Presets

When creating a webhook endpoint, choose a platform preset to have the payload automatically formatted for your notification tool. No middleware required.

| Platform | Format | Auth |
|---|---|---|
| **Generic (HTTP)** | Raw JSON with `event`, `timestamp`, and `data` fields. HMAC-SHA256 signature in `X-MitchRisk-Signature` header | Server-side HMAC secret (not exposed in UI/API) |
| **Slack** | Slack Block Kit message with header, fields section, and timestamp context. Uses `blocks` array with `mrkdwn` formatting | URL-based (Slack incoming webhook) |
| **Microsoft Teams** | Adaptive Card with `FactSet` layout. Uses `application/vnd.microsoft.card.adaptive` content type | URL-based (Teams incoming webhook connector) |
| **Discord** | Discord embed with title, colour bar, inline fields, timestamp, and footer. Uses `embeds` array | URL-based (Discord webhook URL) |

For Slack, Teams, and Discord, paste your platform's incoming webhook URL directly into the **URL** field. The signing process is handled by the platform's URL-level authentication — no HMAC headers are sent for these presets.

## Event Types

All five event types are wired end-to-end and fire automatically when their trigger conditions are met. The cron-driven overdue and certification-expiring events are dispatched independently of SMTP configuration or email delivery.

| Event | When It Fires |
|---|---|
| `ASSESSMENT_SUBMITTED` | A vendor submits their questionnaire |
| `ASSESSMENT_OVERDUE` | Cron detects an assessment at or past the escalation threshold, independently of SMTP or escalation email delivery |
| `FINDING_CREATED` | Auto-scoring generates a new finding from a non-compliant answer |
| `FINDING_RESOLVED` | A finding's status changes from `OPEN` to `REMEDIATED` or `RISK_ACCEPTED` |
| `CERTIFICATION_EXPIRING` | Cron detects a certification in the 30 or 7 day expiry window, independently of SMTP or expiry email delivery |

Each endpoint subscribes to the events you select — you can configure different endpoints for different event types.

## Creating an Endpoint

1. Go to **Admin → Webhooks**
2. Click **Add endpoint**
3. Enter a **name** to identify the endpoint (e.g. "Slack alerts")  
4. Choose a **platform** preset (Generic, Slack, Microsoft Teams, Discord)  
5. Enter the **HTTPS URL** that will receive the webhook  
6. Select the **events** to subscribe to (all checked by default)  
7. Click **Create**

A 32-byte hex signing secret is generated automatically for each endpoint and stored encrypted at rest (AES-256-GCM using `APP_ENCRYPTION_KEY`) for signing Generic deliveries. Legacy plaintext secrets are encrypted automatically on startup. The secret is not shown in the UI or returned by the API. Slack, Microsoft Teams, and Discord presets use the platform URL's own authentication and do not send an HMAC header.

Webhook URLs must use HTTPS and resolve to a public address: loopback, private, link-local, and internal hosts are rejected at creation and delivery, DNS is re-checked before each delivery, HTTP redirects are not followed, and the connection uses the validated resolved address with the original Host/SNI so DNS cannot be rebound between validation and connect.

## Payload Format

Every webhook delivery is an `HTTP POST`. **Generic** deliveries send a JSON body with the following envelope; Slack, Microsoft Teams, and Discord presets send the platform-specific message structures described in Platform Presets instead.

```json
{
  "event": "ASSESSMENT_SUBMITTED",
  "timestamp": "2026-07-11T10:30:00.000Z",
  "data": {
    "assessmentId": "cmrfr...",
    "vendorId": "cmrfr...",
    "vendorName": "Acme Corp",
    "score": 0.85
  }
}
```

The `data` object varies by event type. Assessment events include the assessment ID, vendor information, and score when available. Finding events include the finding ID, severity, and assessment reference (with resolution `status` on `FINDING_RESOLVED` events). Certification events include the certification name, vendor, and expiry date.

## Verifying Generic Payloads

Every **Generic** delivery includes an HMAC-SHA256 signature in the `X-MitchRisk-Signature` header; Slack, Microsoft Teams, and Discord deliveries do not carry an HMAC header:

```
X-MitchRisk-Signature: sha256=<hex-encoded-hmac>
X-MitchRisk-Event: ASSESSMENT_SUBMITTED
```

The platform signs Generic deliveries with the endpoint's server-side secret. The secret is stored encrypted at rest with `APP_ENCRYPTION_KEY` and is not retrievable through the UI/API or deployment configuration; the verification examples below apply only if the operator decrypts the stored secret using the application encryption key:

```javascript
// Node.js
const crypto = require("crypto");

function verifySignature(payload, signature, secret) {
  const expected = crypto
    .createHmac("sha256", secret)
    .update(JSON.stringify(payload))
    .digest("hex");
  return crypto.timingSafeEqual(
    Buffer.from(signature.replace("sha256=", "")),
    Buffer.from(expected)
  );
}
```

```python
# Python
import hmac
import hashlib

def verify_signature(payload: bytes, signature: str, secret: str) -> bool:
    expected = hmac.new(
        secret.encode(), payload, hashlib.sha256
    ).hexdigest()
    received = signature.replace("sha256=", "")
    return hmac.compare_digest(expected, received)
```

Always use constant-time comparison (`timingSafeEqual` / `compare_digest`) to prevent timing attacks.

## Delivery Behaviour

- **10-second timeout** — if your endpoint does not respond within 10 seconds, the delivery is considered failed
- **No retries** — failed deliveries are not automatically retried. The platform logs a warning server-side
- **No ordering guarantee** — events fire in the order they occur, but network delivery is best-effort
- **Disabled endpoints** — endpoints that are disabled will not receive any deliveries

## Managing Endpoints

| Action | Description |
|---|---|
| **Enable / Disable** | Toggle an endpoint on or off without deleting it. Disabled endpoints retain their configuration and secret |
| **Delete** | Permanently remove an endpoint. The secret is destroyed — you cannot recover a deleted endpoint's configuration |
| **Event subscription** | Currently, events are selected at creation time. To change subscribed events, delete and re-create the endpoint |

## Example: Slack Notification on Assessment Submission

A common integration pattern is forwarding assessment submissions to a Slack channel. Set up a **Generic** webhook endpoint pointing to your integration middleware (e.g., a small Cloudflare Worker or Lambda) that:

1. Receives the `ASSESSMENT_SUBMITTED` event
2. For Generic payloads, verifies the `X-MitchRisk-Signature` header using the endpoint's signing secret (managed outside the UI, since the UI/API does not expose it)
3. Formats a Slack message and posts it to your Slack incoming webhook

Alternatively, choose the **Slack** platform preset and paste the Slack incoming webhook URL directly; Slack's URL auth is used and no HMAC header is sent.

## Security

- **Signing secret is generated server-side** — each endpoint has a random 32-byte hex secret used to sign Generic payloads, encrypted at rest with `APP_ENCRYPTION_KEY`; it is not displayed in the UI or returned by the API
- **Use HTTPS / public targets only** — URLs must use HTTPS and resolve to public addresses; internal, loopback, and link-local destinations are rejected, redirects are refused, and outbound connections use the validated resolved address with Host/SNI pinning
- **No retries / 10s timeout** — failed deliveries are logged server-side and not retried; the request aborts after 10 seconds
- **Payload verification** — Generic deliveries include the `X-MitchRisk-Signature` header; the current UI/API does not expose the secret for client-side verification
