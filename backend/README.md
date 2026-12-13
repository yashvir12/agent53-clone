# agent53-backend

FastAPI + SQLAlchemy 2.0 + Alembic backend for the AWS Route 53 console clone. It provides server-side session authentication, hosted zones, DNS record sets with validation, BIND zone-file import/export, health checks, and SQLite persistence (WAL mode).

- **Interactive API docs:** `/api/docs` (Swagger UI)
- **OpenAPI schema:** `/openapi.json`
- **Health check:** `/api/v1/health`

## Requirements

- Python 3.12+
- pip

## Local development

```bash
python -m venv .venv
# Linux / macOS
source .venv/bin/activate
# Windows PowerShell
# .\.venv\Scripts\Activate.ps1

pip install -e ".[dev]"
cp .env.example .env        # optional; sane defaults are built in
alembic upgrade head
uvicorn app.main:app --reload --port 8000
```

The app also runs `alembic upgrade head` and (when `SEED_DEMO=1`) seeds demo data during startup, so `uvicorn` alone is enough after install.

### Demo credentials

When `SEED_DEMO=1` and the `users` table is empty, startup seeds:

| Field | Value |
|---|---|
| Account ID | `123456789012` |
| IAM user | `admin` |
| Password | `Route53Demo!23` (`DEMO_PASSWORD`) |

## Environment variables

| Variable | Default | Description |
|---|---|---|
| `DATABASE_URL` | `sqlite:///./route53.db` | SQLAlchemy URL. `postgres://` / `postgresql://` URLs are normalized to the bundled psycopg driver (e.g. Neon). |
| `SESSION_TTL_HOURS` | `168` | Session lifetime with "Remember me" |
| `SESSION_SHORT_TTL_HOURS` | `12` | Session lifetime without "Remember me" |
| `SEED_DEMO` | `1` | Seed demo user/zones on startup when the DB is empty |
| `DEMO_PASSWORD` | `Route53Demo!23` | Password for the seeded `admin` user |
| `COOKIE_SECURE` | `0` | Set to `1` when served over HTTPS |
| `PORT` | `8000` | Port used by the container command |

## Tests and quality checks

```bash
ruff check app tests
mypy app
pytest --cov=app
```

## Docker

```bash
docker build -t agent53-backend .
docker run --rm -p 8000:8000 \
  -e COOKIE_SECURE=0 \
  -v route53_data:/data \
  agent53-backend
```

The image listens on `$PORT` (default `8000`) and stores SQLite data in `/data` by default.

## Deploy on Render

This repository includes a `render.yaml` Blueprint.

1. Push the repository to GitHub (already configured).
2. In Render, choose **New → Blueprint**, select this repository, and apply.
3. Set `DEMO_PASSWORD` (marked `sync: false`) in the service environment.
4. Set `DATABASE_URL` (marked `sync: false`) to your Postgres URL, e.g. a Neon
   connection string (`postgresql://...?sslmode=require`). The app automatically
   uses the bundled psycopg driver.
5. Copy the service URL, e.g. `https://agent53-backend.onrender.com`, and use it as
   `BACKEND_URL` for the frontend deployment.

`COOKIE_SECURE=1` is enabled in the Blueprint because Render serves HTTPS.

### Migrate local SQLite data to Neon

The application seeds demo data automatically, but you can mirror your local
`route53.db` (including any changes made in the UI) into Neon:

```bash
cd backend
pip install -e ".[dev]"
export SOURCE_DATABASE_URL=sqlite:///./route53.db
export TARGET_DATABASE_URL=postgresql://user:pass@ep-xxx.region.aws.neon.tech/neondb?sslmode=require
python scripts/sync_sqlite_to_postgres.py
```

Use the **direct** Neon host (no `-pooler`) for this command; use the **pooled**
host (`-pooler`) for the Render `DATABASE_URL`. The script runs `alembic upgrade
head` on the target, replaces target rows with the SQLite rows, and resets
Postgres sequences.

## CI/CD

`.github/workflows/ci.yml` runs Ruff, Mypy, Pytest, and applies Alembic
migrations against Postgres 16 on every push/PR. On pushes to `main`, it triggers
a Render deploy after the checks pass.

Required repository secret:

| Secret | Where to get it |
|---|---|
| `RENDER_API_KEY` | Render → Account Settings → API Keys |

**Persistence:** the free plan has an ephemeral filesystem, so the SQLite database is recreated and re-seeded on every restart/redeploy. To keep data, upgrade the instance and attach a persistent disk mounted at `/data` (the `disk:` block is included, commented out, in `render.yaml`). Keep `DATABASE_URL=sqlite:////data/route53.db`.

## API overview

| Prefix | Purpose |
|---|---|
| `/api/v1/auth` | Login, logout, current session |
| `/api/v1/hosted-zones` | Hosted zone CRUD, VPC association, DNSSEC metadata |
| `/api/v1/hosted-zones/{zone_id}/records` | Record set CRUD and routing policies |
| `/api/v1/hosted-zones/{zone_id}/export` | BIND zone-file export |
| `/api/v1/import` | BIND zone-file import |
| `/api/v1/meta` | Account/region metadata |
| `/api/v1/extras` | Health checks, resolver endpoints, traffic policies, CIDR collections, firewall rules, domains, profiles |
