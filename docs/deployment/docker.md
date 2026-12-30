# Docker Deployment

Deploy Mitch‑Risk with Docker Compose for a self-hosted, single-container setup.

## Quick Deploy (pre-built image)

No build tools required — just Docker. Pull the pre-built image from
[GitHub Container Registry](https://github.com/mitchelljfranklin/mitch-risk/pkgs/container/mitch-risk):

```bash
curl -O https://raw.githubusercontent.com/mitchelljfranklin/mitch-risk/master/docker-compose.pull.yml
```

Create a `.env` file with your secrets:

```env
POSTGRES_PASSWORD=<a strong password>
AUTH_SECRET=<your-secret>
APP_ENCRYPTION_KEY=<your-key-min-32-chars>
CRON_SECRET=<your-secret>
APP_URL=http://localhost:3000
```

```bash
docker compose -f docker-compose.pull.yml up -d
```

The stack includes two containers:
- **app** — Next.js application server (bound to `127.0.0.1:3000`; put a reverse proxy in front for external access)
- **db** — PostgreSQL database (internal network, port 5432)

### Portainer

A ready-to-customize template is available for Portainer's stack deployment:

```bash
curl -O https://raw.githubusercontent.com/mitchelljfranklin/mitch-risk/master/docker-compose.portainer.yml
```

Paste the contents into Portainer's stack editor, set the required `POSTGRES_PASSWORD`, `AUTH_SECRET`, `APP_ENCRYPTION_KEY`, `CRON_SECRET`, and `APP_URL` environment variables (set `TRUSTED_PROXY_COUNT` to match your proxy hops), and deploy.

## Quick Deploy (build from source)

```bash
git clone https://github.com/mitchelljfranklin/mitch-risk.git
cd mitch-risk
cp .env.example .env
```

Edit `.env` with your secrets, then:

```bash
docker compose up -d
```

## Secrets to Change

> **Required.** The Compose stack no longer ships default database or signing secrets. Set these before starting; the database port is bound to localhost only.

| Secret | Location | Purpose |
|--------|----------|---------|
| `AUTH_SECRET` | `.env` | JWT signing key for sessions |
| `APP_ENCRYPTION_KEY` | `.env` | AES-256-GCM key for encrypting secrets at rest |
| `CRON_SECRET` | `.env` | Secret for triggering cron jobs |
| `POSTGRES_PASSWORD` | `.env` | Database password (use URL-safe characters, or set `DATABASE_URL` explicitly with a percent-encoded password) |

### Container Security

- **Non-root user:** The application container runs as the `node` user (not root) for defense in depth.
- **Minimal runtime tooling:** the production runner derives from a minimal Debian base containing only the Node binary, so npm, npx, and corepack are never present in the runtime image; dependencies are pruned in a build stage and startup migrations/seeding invoke the local Prisma CLI directly through Node.
- **Resource limits:** Both the app and database containers have configurable resource limits:
  - `APP_CPU_LIMIT` (default: 1.0), `APP_MEMORY_LIMIT` (default: 1g)
  - `DB_CPU_LIMIT` (default: 0.5), `DB_MEMORY_LIMIT` (default: 512m)
  - Set these in `.env` or `docker-compose.yml` to tune or disable limits for your deployment.

### Generate Strong Secrets

```bash
# On Linux/macOS
openssl rand -hex 32    # For AUTH_SECRET, APP_ENCRYPTION_KEY, CRON_SECRET
```

```powershell
# On Windows PowerShell
-join ((48..57) + (65..90) + (97..122) | Get-Random -Count 64 | ForEach-Object { [char]$_ })
```

## First-Run Setup

1. After `docker compose up -d`, open `http://localhost:3000/setup`.
2. Create your first admin account.
3. The `/setup` page is only available when zero users exist; once an account exists it redirects to `/login`.

> The production container requires `CRON_SECRET` to boot. Set it in `.env` before starting.

## Volumes

| Volume | Purpose | Backup? |
|--------|---------|:------:|
| `db_data` | PostgreSQL data directory | Yes |
| `evidence_data` | Uploaded files (evidence, logos, attachments) | Yes |

> **Do not run `docker compose down -v`** unless you intend to wipe all data. The `-v` flag deletes both volumes.

## Environment Variables in Compose

The expected `.env` file for Docker Compose (the app's `DATABASE_URL` is constructed from these database variables):

```env
POSTGRES_USER=mitch
POSTGRES_PASSWORD=<a URL-safe strong password; use openssl rand -hex 32>
POSTGRES_DB=mitch_risk
AUTH_SECRET=<your-secret>
APP_ENCRYPTION_KEY=<your-key-min-32-chars>
CRON_SECRET=<your-secret>
APP_URL=https://risk.example.com
EVIDENCE_STORAGE_PATH=/app/.storage/evidence
TRUSTED_PROXY_COUNT=1
# Optional:
# DATABASE_URL=postgresql://mitch:<percent-encoded-password>@db:5432/mitch_risk?schema=public
# SKIP_SEED=true
# CLIENT_IP_HEADER=cf-connecting-ip
# AUTH_URL=https://risk.example.com
# AUTH_MICROSOFT_ENTRA_ID_ISSUER=https://login.microsoftonline.com/<tenant-guid>/v2.0
# SCHEDULER_ENABLED=false
```

Compose interpolates `POSTGRES_PASSWORD` directly into its default `DATABASE_URL`, so URL-reserved characters (`@`, `:`, `/`, `#`, `?`, `%`) in the password will break the connection string. Use a URL-safe password (for example the hex output from `openssl rand -hex 32`), or set `DATABASE_URL` explicitly with the password percent-encoded. The external-database template (`docker-compose.external-db.yml`) always uses `DATABASE_URL` directly.

All app service templates (`docker-compose.yml`, `docker-compose.pull.yml`,
`docker-compose.external-db.yml`, and `docker-compose.portainer.yml`) pass
`SKIP_SEED`, `CLIENT_IP_HEADER`, `AUTH_URL`, `AUTH_MICROSOFT_ENTRA_ID_ISSUER`, and
`SCHEDULER_ENABLED` through to the container. Leave `SKIP_SEED`, `CLIENT_IP_HEADER`,
`AUTH_MICROSOFT_ENTRA_ID_ISSUER`, and `SCHEDULER_ENABLED` unset unless needed
(`SCHEDULER_ENABLED` defaults to enabled); in production `AUTH_URL` defaults to
`APP_URL`. `AUTH_MICROSOFT_ENTRA_ID_ISSUER` must be a tenant-specific issuer URL using the GUID tenant ID to
enable built-in Microsoft Entra ID sign-in.

## External Database

You can use an existing PostgreSQL instance (on-premises, cloud-hosted, or
a separate Docker container) instead of the bundled `db` service.

### Option A: App container only (external DB)

Use `docker-compose.external-db.yml` and set a single env var:

```bash
# Point to your existing PostgreSQL database
export DATABASE_URL="postgresql://user:pass@host:5432/mitch_risk?schema=public"

# Set the same secrets as the all-in-one deploy
export AUTH_SECRET=<your-secret>
export APP_ENCRYPTION_KEY=<your-key>
export CRON_SECRET=<your-secret>

docker compose -f docker-compose.external-db.yml up -d
```

The app auto-applies migrations and runs the idempotent seed on every start unless `SKIP_SEED=true`.

### Option B: Standalone Postgres container

Use `docker-compose.db-only.yml` to run just the database, then connect the
app container to it through their shared Compose project network. Use the same
project name for both commands so the app can resolve the database service by
its Compose DNS name, `db`:

```bash
# Start the database container in the same Compose project
docker compose -p mitch-risk -f docker-compose.db-only.yml up -d

# Then start the app in that same project and connect to the db service
export DATABASE_URL="postgresql://mitch:<your-strong-password>@db:5432/mitch_risk?schema=public"
docker compose -p mitch-risk -f docker-compose.external-db.yml up -d
```

The database port is published on host loopback only, so `localhost:5432` is
valid from the host machine but not from inside the app container (where
`localhost` is the app container itself). If the app runs under a different
Compose project or on another host, point `DATABASE_URL` at a hostname or
network address that reaches the PostgreSQL container instead.

### Option C: Manual DB setup

If you prefer to run migrations and seed manually before deploying the app
container:

```bash
# From the project root, with DATABASE_URL set:
DATABASE_URL="postgresql://..." bash scripts/setup-db.sh
```

Or on Windows:

```powershell
$env:DATABASE_URL = "postgresql://..."
.\scripts\setup-db.ps1
```

The seed is idempotent and runs migrations and seed data on every invocation, so
recreated databases are seeded automatically and existing installations receive
seed repairs without manual intervention. The app container also runs the seed
on every startup unless `SKIP_SEED=true`.

Then deploy the app container with `SKIP_SEED=true` to prevent the container
from running the seed a second time:

```bash
export SKIP_SEED=true
docker compose -f docker-compose.external-db.yml up -d
```

### Azure Database for PostgreSQL

When using Azure PostgreSQL Flexible Server, append `sslmode=require` to
the connection string:

```
DATABASE_URL="postgresql://user:pass@server.postgres.database.azure.com:5432/mitch_risk?schema=public&sslmode=require"
```

See the full [Azure Container Apps deployment guide](./azure-container-apps).

## Upgrading

### Pre-built image

```bash
docker compose -f docker-compose.pull.yml pull
docker compose -f docker-compose.pull.yml down
docker compose -f docker-compose.pull.yml up -d
```

### Build from source

```bash
git pull
docker compose down
docker compose build --no-cache
docker compose up -d
```

Migrations run automatically on container start (`prisma migrate deploy`). Upgrading from a release before server-enforced portal token expiry backfills active legacy links; links already older than 30 days at upgrade receive a one-time 30-day grace window instead of expiring immediately (see [Assessments](../user-guides/assessments#sending-an-assessment)).

## Multi-Container Considerations

The in-memory rate limiter is per-process — correct for single-container deployment. If you scale the app horizontally:
- Add a shared Redis instance for rate limiting
- Set `TRUSTED_PROXY_COUNT` correctly for all proxy hops
- Scheduled jobs are serialized across instances by a database-backed lease under normal operation, and a run aborts remaining side-effecting jobs if lease renewal is lost or the lease expires. The lease uses the application clock, so keep host clocks synchronized; a stall longer than the lease TTL can briefly allow overlap. The built-in scheduler can safely run on every instance. A scaled Compose service (`--scale app=N`) passes the same environment to every replica. To run the internal scheduler on only one independently configured instance, set `SCHEDULER_ENABLED=false` on every other instance (or set it to `false` everywhere and use external scheduling); separate independent deployments, not replicas of one scaled service, are required for different environment values. This switch is separate from the shared **Admin → Scheduling** toggle.

## Scheduled Tasks

Scheduled jobs run **inside the app by default** (unless the instance sets `SCHEDULER_ENABLED=false`) — every five minutes the application checks for due work itself; no host crontab or external scheduler is required. Verify under Admin → Health (Scheduler card and Scheduled jobs) or Admin → Scheduling (scheduler status and Last run), where you can also disable the built-in scheduler across all instances.

If you prefer external scheduling, disable the built-in scheduler in Admin → Scheduling and point a system cron at the secured endpoint:

```bash
# Every 5 minutes
*/5 * * * * curl -H "x-cron-secret: $CRON_SECRET" http://localhost:3000/api/cron/run
```

This triggers, in order: assessment-overdue webhooks, vendor reminders, overdue escalations, certification-expiring webhooks and certification/contract expiry notices, pending scoring recalculation retries, scheduled board pack delivery, legacy recurring assessment creation, audit log pruning, email log pruning, webhook trigger pruning, orphaned file sweep, and the daily update check (when automatic checks are enabled).

## Rotating Encryption Keys

`APP_ENCRYPTION_KEY` is used to encrypt secrets stored in the database (SMTP password, SSO client secrets, cloud storage credentials, Generic webhook signing secrets, and the portal token re-display copy). **Changing this key is destructive** - all encrypted secrets become permanently unreadable. There is no key versioning or re-encryption mechanism. Vendor portal links keep working through the SHA-256 token hash; regenerate the link to refresh the encrypted copy. Reminder emails need that encrypted copy to build the vendor portal URL, so reminders are skipped for assessments whose link was encrypted with the old key until staff regenerate the link.

**To rotate safely:**

1. Before changing `APP_ENCRYPTION_KEY`, confirm you have the current plaintext values available from your secret store (SMTP password, SSO client secrets, cloud credentials). The Admin UI never returns stored secrets, so they cannot be read back from the app.
2. Change the key in `.env` (or in the environment/secrets manager that supplies `APP_ENCRYPTION_KEY` to `docker-compose.yml`).
3. Restart the container.
4. Re-enter the SMTP, SSO, and storage secrets in Admin; they will be encrypted with the new key. Delete and recreate any Generic webhook endpoints so they receive new signing secrets (deliveries are skipped while a secret is unreadable; Slack, Microsoft Teams, and Discord presets are unaffected). Regenerate active assessment portal links where reminder emails are needed.

**To recover after an accidental key change:**

1. Restore the previous `APP_ENCRYPTION_KEY` value.
2. Restart the container — existing encrypted secrets will be readable again.
3. Follow the safe rotation procedure above.

If the previous key has been permanently lost, all affected settings must be re-entered manually.
