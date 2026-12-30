# Quick Start

Get Mitch‑Risk running in minutes with Docker Compose.

## Prerequisites

- [Docker](https://docs.docker.com/get-docker/) and Docker Compose installed
- [Node.js](https://nodejs.org/) >= 26.15 (for local development only)
- [Git](https://git-scm.com/) (to clone the repository)

## Docker Compose Quickstart

### Pre-built image (recommended)

No build tools required — just Docker. Use the pre-built image from
[GitHub Container Registry](https://github.com/mitchelljfranklin/mitch-risk/pkgs/container/mitch-risk):

```bash
curl -O https://raw.githubusercontent.com/mitchelljfranklin/mitch-risk/master/docker-compose.pull.yml
```

Create a `.env` file with your secrets:

```env
POSTGRES_PASSWORD=<a URL-safe strong password; use openssl rand -hex 32>
AUTH_SECRET=<generate a strong random string>
APP_ENCRYPTION_KEY=<at least 32 random characters>
CRON_SECRET=<another strong random string>
APP_URL=http://localhost:3000
```

Compose builds `DATABASE_URL` from `POSTGRES_PASSWORD`, so use a URL-safe password (for example hex from `openssl rand -hex 32`), or set `DATABASE_URL` explicitly with the password percent-encoded.

```bash
docker compose -f docker-compose.pull.yml up -d
```

> **Portainer users:** A ready-to-customize template is available at
> [`docker-compose.portainer.yml`](https://github.com/mitchelljfranklin/mitch-risk/blob/master/docker-compose.portainer.yml).
> Paste it into Portainer's stack editor and set the required `POSTGRES_PASSWORD`, `AUTH_SECRET`, `APP_ENCRYPTION_KEY`, `CRON_SECRET`, and `APP_URL` environment variables.

### Build from source

```bash
git clone https://github.com/mitchelljfranklin/mitch-risk.git
cd mitch-risk
cp .env.example .env
```

Edit `.env` and set your own secrets:

```env
POSTGRES_PASSWORD=<a URL-safe strong password; use openssl rand -hex 32>
AUTH_SECRET=<generate a strong random string>
APP_ENCRYPTION_KEY=<at least 32 random characters>
CRON_SECRET=<another strong random string>
APP_URL=http://localhost:3000
```

Start the stack:

```bash
docker compose up -d
```

## First Login

1. Open `http://localhost:3000/setup` in your browser.
2. Create your first admin account (email + password, minimum 12 characters).
3. The `/setup` page is only available when no users exist - once an account exists it redirects to `/login`.

## Next Steps

After logging in, configure the platform:

1. **Configure email** — go to Admin → Email, enter your SMTP server details.
2. **Create a template** — go to Templates, build a questionnaire with sections and questions (four complete questionnaires for ISO 27001, SOC 2, NIST CSF, and Essential Eight are already seeded and ready to use).
3. **Add a vendor** — go to Vendors, create a vendor profile with contact info.
4. **Send an assessment** — create an assessment for the vendor from your template and send it.
5. **Review responses** - when the vendor submits, the answers are auto-scored and findings are generated; review the answers and decisions.

## Local Development

```bash
npm install
cp .env.example .env
# Edit .env: set AUTH_SECRET, APP_ENCRYPTION_KEY, and CRON_SECRET, and uncomment
# DATABASE_URL for your local PostgreSQL instance.
npx prisma migrate dev
npm run db:seed
npm run dev
```

Open `http://localhost:3000`.

### Useful Commands

| Command | Purpose |
|---------|---------|
| `npm run dev` | Start dev server |
| `npm run build` | Production build |
| `npm run lint` | Run ESLint |
| `npm run typecheck` | TypeScript check |
| `npm run format:check` | Prettier format check |
| `npm run precheck` | Run typecheck + lint + format:check (same as CI) |
| `npm run test` | Run unit + integration tests |
| `npm run test:e2e` | Run Playwright e2e tests |
| `npm run db:migrate` | Apply Prisma migrations |
| `npm run db:seed` | Seed the database |

## Environment Variables

| Variable | Required | Default | Description |
|----------|----------|---------|-------------|
| `DATABASE_URL` | Yes | - | PostgreSQL connection string (Compose builds it from `POSTGRES_*`; set explicitly for local development or an external database) |
| `AUTH_SECRET` | Yes | — | Auth.js JWT signing secret (min 32 chars, used for session tokens) |
| `APP_ENCRYPTION_KEY` | Yes | — | Key for AES-256-GCM encryption of secrets at rest (min 32 chars) |
| `CRON_SECRET` | Yes (prod) | — | Secret passed in `X-Cron-Secret` header to trigger cron jobs |
| `APP_URL` | No | `http://localhost:3000` | Public URL used for portal links and, in production, auth callbacks |
| `EVIDENCE_STORAGE_PATH` | No | `./.storage/evidence/` | Directory for local file storage |
| `TRUSTED_PROXY_COUNT` | Yes (prod) | `1` in Compose; `0` in code | Number of trusted reverse proxy hops for client IP resolution; production boot requires this > 0 or `CLIENT_IP_HEADER` |
| `CLIENT_IP_HEADER` | No | — | Optional dedicated header for client IP (e.g. `cf-connecting-ip`); satisfies the production trusted-proxy requirement |
| `AUTH_URL` | No | `APP_URL` in production; unset in development | Override for auth callbacks if different from `APP_URL` |
| `AUTH_MICROSOFT_ENTRA_ID_ISSUER` | For Entra SSO | - | Pinned tenant issuer `https://login.microsoftonline.com/<tenant-guid>/v2.0` (GUID only, not a domain name); required to enable built-in Microsoft Entra ID sign-in |
| `SKIP_SEED` | No | `false` | Set `true` to skip the idempotent seed that otherwise runs on every container startup |
| `SCHEDULER_ENABLED` | No | `true` | Set `false` to disable the in-process scheduler and drive jobs externally via `/api/cron/run` |

> **Important:** `CRON_SECRET` must be set in production. The app refuses to boot without it (except during `next build`). `TRUSTED_PROXY_COUNT` must match your actual proxy hop count, or `CLIENT_IP_HEADER` must be set; production refuses to boot when `TRUSTED_PROXY_COUNT` is `0` and `CLIENT_IP_HEADER` is unset. See [Reverse Proxy](./deployment/reverse-proxy) for details.
