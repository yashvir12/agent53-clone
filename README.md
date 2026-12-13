# AWS Route 53 Console Clone

A full-stack clone of the **AWS Route 53** console built with **Next.js (App Router, TypeScript strict, Cloudscape Design System)**, **FastAPI**, **SQLAlchemy 2.0**, **Alembic**, and **SQLite (WAL mode)**. It provides authentic AWS Cloudscape look-and-feel, server-side session authentication, full CRUD with search/filter/sort/pagination for Hosted Zones and DNS Record Sets, DNS validation, BIND zone file import/export, dark/compact modes, and keyboard shortcuts.

> **Interactive API Docs:** FastAPI serves Swagger UI at [`https://agent53-backend.onrender.com/api/docs`](https://agent53-backend.onrender.com/api/docs) (or [`http://127.0.0.1:8000/api/docs`](http://127.0.0.1:8000/api/docs) locally; Next.js proxies `/api/:path*` to the backend).

---

## Live Demo & Deployed URLs

| Service | URL |
|---|---|
| **Frontend (Next.js on Vercel)** | https://agent53-frontend.vercel.app |
| **Backend API (FastAPI on Render)** | https://agent53-backend.onrender.com |
| **API Docs (Swagger UI)** | https://agent53-backend.onrender.com/api/docs |
| **Health Check** | https://agent53-backend.onrender.com/api/v1/health |

- **Database:** Neon Postgres (`production`, migrations at `0002`, seeded with 3 hosted zones, 197 record sets, 212 record values, 4 health checks, and full Route 53 demo resources).
- **Demo Login:** Account `123456789012` (or `demo-account`) · User `admin` · Password `Route53Demo!23`

---

## Table of Contents

1. [Setup Instructions](#1-setup-instructions)
2. [Architecture Overview](#2-architecture-overview)
3. [Database Schema](#3-database-schema)
4. [API Overview](#4-api-overview)
5. [Features, Bonus Coverage & Keyboard Shortcuts](#5-features-bonus-coverage--keyboard-shortcuts)
6. [Decisions Log](#6-decisions-log)
7. [Known Limitations](#7-known-limitations)

---

## 1. Setup Instructions

### Prerequisites

- **Node.js 20+** (built and verified with Node 22 / 24) and **npm**
- **Python 3.12+**
- **Docker & Docker Compose** (optional, for containerized production-like execution)

### Demo Credentials & Seeded Data

When `SEED_DEMO=1` (enabled by default) and the `users` table is empty, startup automatically seeds a demo IAM account and three sample hosted zones:

| Field | Value |
|---|---|
| **Account ID** | `123456789012` |
| **Account Alias** | `demo-account` |
| **IAM User Name** | `admin` |
| **Password** | `Route53Demo!23` *(configurable via `DEMO_PASSWORD`)* |

Seeded hosted zones (`backend/app/seed.py`):
- **`example.com.`** (`Z0123456789EXA`, Public): ~40 records covering `A`, `AAAA`, `CNAME`, `MX`, `TXT` (SPF/DMARC/verification), `SRV`, `CAA`, `PTR`, `NS`, wildcard (`*.apps.example.com.`), weighted routing (`api.example.com.`), and an Alias record (`edge.example.com.`).
- **`internal.example.local.`** (`Z0123456789INT`, Private): associated with `vpc-0a1b2c3d4e5f60001` (`us-east-1`) and internal `A` records.
- **`big.example.org.`** (`Z0123456789BIG`, Public): 150 `A` records (`record001`–`record150`) plus apex `NS`/`SOA` for pagination, sorting, and search testing.

### Local Development Setup

#### 1) Backend (`backend/`)

**Linux / macOS:**

```bash
cd backend
python3.12 -m venv .venv
source .venv/bin/activate
pip install -e ".[dev]"
alembic upgrade head
uvicorn app.main:app --reload --port 8000
```

**Windows (PowerShell):**

```powershell
cd backend
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -e ".[dev]"
.\.venv\Scripts\alembic.exe upgrade head
.\.venv\Scripts\uvicorn.exe app.main:app --reload --port 8000
```

> Note: FastAPI's startup lifespan (`backend/app/main.py`) also runs `alembic upgrade head` and `seed_demo` automatically on boot.

#### 2) Frontend (`frontend/`)

```bash
cd frontend
npm ci
npm run dev
```

Open **`http://localhost:3000`**. Next.js rewrites `/api/:path*` to `BACKEND_URL` (`http://127.0.0.1:8000` by default).

Root workspace helper scripts are also defined in root `package.json`:
- `npm run dev:backend` — starts `uvicorn` on port `8000` (Windows venv path)
- `npm run dev:frontend` — starts `next dev` on port `3000`
- `npm run gen:api` — regenerates `frontend/src/types/api.d.ts` from `backend/openapi.json` via `openapi-typescript`

### Docker Compose (Single-Container Production Rehearsal)

Run both Next.js (`output: "standalone"`) and FastAPI (`uvicorn --workers 1`) in one container with SQLite persisted to a named Docker volume (`route53_data:/data`):

```bash
docker compose up --build
```

Then visit **`http://localhost:3000`**.

- `docker-compose.yml` sets `COOKIE_SECURE="0"` so session cookies work over local `http://localhost:3000`, `SEED_DEMO="1"`, and `DATABASE_URL=sqlite:////data/route53.db`.
- For HTTPS production deployments, the `Dockerfile` defaults to `COOKIE_SECURE=1` and exposes port `3000` with `VOLUME /data` and a `HEALTHCHECK` against `/api/v1/health`.
- To hide the demo credentials hint box on `/login` in a production build, pass `--build-arg NEXT_PUBLIC_SHOW_DEMO_HINT=false` to `docker build`.

### Environment Variables

| Variable | Default (Dev / Container) | Scope | Description |
|---|---|---|---|
| `DATABASE_URL` | `sqlite:///./route53.db` (dev) / `sqlite:////data/route53.db` (Docker) | Backend | SQLAlchemy SQLite database URL |
| `SESSION_TTL_HOURS` | `168` | Backend | Session lifetime in hours when **Remember me** is checked (7 days) |
| `SESSION_SHORT_TTL_HOURS` | `12` | Backend | Session lifetime in hours when **Remember me** is unchecked |
| `SEED_DEMO` | `1` (`True`) | Backend | Seeds the demo user and sample hosted zones if `users` is empty |
| `DEMO_PASSWORD` | `Route53Demo!23` | Backend | Password set for the seeded `admin` user |
| `COOKIE_SECURE` | `0` (dev & Compose) / `1` (Dockerfile prod) | Backend | Sets the `Secure` flag on the `r53_session` cookie (requires HTTPS when `1`) |
| `BACKEND_URL` | `http://127.0.0.1:8000` | Frontend | Target origin used by Next.js `rewrites()` for `/api/:path*` |
| `PORT` | `3000` | Frontend / Container | HTTP port Next.js standalone server listens on (`0.0.0.0:$PORT`) |
| `NEXT_PUBLIC_SHOW_DEMO_HINT` | `true` (unset !== `"false"`) | Frontend (build-time) | Controls visibility of the demo credentials banner on `/login` |
| `E2E_BASE_URL` | `http://localhost:3000` | Playwright E2E | Optional external base URL to run Playwright tests against a running container |

### Running Tests & Quality Checks

**Backend (`backend/`):**

```bash
# Linux/macOS (.venv/bin/...) or Windows (.venv\Scripts\...)
ruff check app tests
mypy app
pytest --cov=app
```

**Frontend (`frontend/`):**

```bash
npm run lint
npx tsc --noEmit
npm test
npm run build
npm run test:e2e   # headless Playwright E2E tests
```

---

## 2. Architecture Overview

### System Diagram

```mermaid
flowchart LR
    Browser["Browser (Cloudscape UI)"] -->|"HTTP/HTTPS :3000"| Next["Next.js 16 Standalone Server (App Router)"]
    Next -->|"SSR / Static Assets"| Browser
    Next -->|"/api/:path* Same-Origin Rewrite"| FastAPI["FastAPI + Uvicorn (127.0.0.1:8000, 1 Worker)"]
    subgraph Backend["Backend Layers (backend/app/)"]
        FastAPI --> Routers["Routers (auth, hosted_zones, records, importexport, meta)"]
        Routers --> Services["Services (zones, records, importexport - single-tx rules)"]
        Services --> DNS["DNS Engine (names, per-type validators, BIND parser, NS/SOA defaults)"]
        Services --> Models["SQLAlchemy 2.0 ORM Models"]
    end
    Models -->|"WAL Mode + FK Enforcement"| SQLite[("SQLite (/data/route53.db)")]
```

### Backend Layering

- **`routers/`** (`auth.py`, `hosted_zones.py`, `records.py`, `importexport.py`, `meta.py`): FastAPI route definitions, query/path/body validation via Pydantic v2 schemas, auth dependency injection (`get_current_user`), and HTTP status codes.
- **`services/`** (`zones.py`, `records.py`, `importexport.py`): Transactional business logic, owner isolation checks, pagination/sorting/filtering queries, and cross-row DNS invariants (CNAME exclusivity, apex restrictions, system record protection, atomic `:batch` and `:batch-delete`).
- **`dns/`** (`names.py`, `validators.py`, `bind.py`, `defaults.py`): Pure DNS normalization (lowercase FQDN with trailing dot, Punycode/ASCII enforcement, wildcard rules), per-type record value validators, `dnspython` BIND zone parsing/formatting, and AWS-style apex `NS` + `SOA` generation.
- **`models/` & `schemas/`**: SQLAlchemy 2.0 declarative models (`User`, `Session`, `HostedZone`, `HostedZoneVpc`, `HostedZoneTag`, `RecordSet`, `RecordValue`) and strict Pydantic v2 I/O contracts exported to `backend/openapi.json`.

### Session Cookie Strategy

- **Same-origin proxy**: The browser only communicates with the Next.js origin (`:3000`). `frontend/next.config.ts` rewrites `/api/:path*` to `${BACKEND_URL}/api/:path*`, eliminating CORS preflights and third-party cookie restrictions in both local development and production containers.
- **Token storage & hashing**: Login (`POST /api/v1/auth/login`) generates a random 256-bit token (`secrets.token_urlsafe(32)`) and stores only its SHA-256 hex digest in the `sessions` table. Failed login attempts are throttled via an in-memory sliding-window rate limiter (`5` failures per `5` minutes per `IP:account:username`).
- **Cookie attributes**: Set on `r53_session` as `HttpOnly; SameSite=Lax; Path=/` (plus `Secure` when `COOKIE_SECURE=1`). Checking **Remember me** sets `Max-Age` to `SESSION_TTL_HOURS` (168h / 7 days); leaving it unchecked creates a browser session cookie backed by `SESSION_SHORT_TTL_HOURS` (12h server expiry).
- **Route guard**: `frontend/src/app/(console)/layout.tsx` queries `GET /api/v1/auth/session` via TanStack Query and redirects unauthenticated visitors (`401`) to `/login?next=<path>`. Authenticated users visiting `/login` are redirected into `/route53/v2/hostedzones`.

### Why Cloudscape Design System (and React 19 / Next 16 Gate)

- **Authentic AWS Console UI**: The real AWS Route 53 Console is built on AWS's open-source **Cloudscape Design System** (`@cloudscape-design/components`, `@cloudscape-design/global-styles`, `@cloudscape-design/collection-hooks`). Using Cloudscape primitives (`AppLayout`, `TopNavigation`, `SideNavigation`, `Table`, `PropertyFilter`, `Pagination`, `CollectionPreferences`, `Wizard`, `Flashbar`, `Modal`, `Tabs`, `FormField`) provides native AWS density, spacing, accessibility (`ariaLabels`), and light/dark token parity rather than approximating them in Tailwind or custom CSS. Only the global footer layout uses a small CSS module (`shell.module.css`).
- **React 19 + Next 16 empirical gate**: Before building application screens, a Phase 1 Playwright gate tested **Next.js `16.5.1` + React `19.3.1`** with `@cloudscape-design/components` `3.0.1439` (`AppLayout`, `Table`, `PropertyFilter`, `Pagination`, `Modal`, `Flashbar`, `Tabs`, `Select`). The gate passed with **zero hydration warnings or `useLayoutEffect` console errors**, so Next 16 + React 19 were retained (no fallback to Next 15 / React 18 was needed).

### State Management & Zero-Flash Theming

- **Server state**: **TanStack Query v5** (`@tanstack/react-query`) manages API fetching, caching, `keepPreviousData` during table pagination/filtering, and cache invalidation on mutations.
- **Client UI stores**: Lightweight `useSyncExternalStore` modules avoid heavy client state libraries:
  - `frontend/src/lib/flash.ts`: Cross-route Flashbar notification queue (survives navigation redirects such as create -> detail; auto-dismisses `success` items after 8 seconds while keeping errors visible).
  - `frontend/src/lib/theme.ts`: Manages Light / Dark / System mode and Comfortable / Compact density persisted in `localStorage` (`r53_theme`, `r53_density`).
- **Pre-paint theme initialization**: `frontend/src/app/layout.tsx` injects an inline `<script>` in `<body>` before hydration that reads `localStorage` and toggles `awsui-dark-mode` and `awsui-compact-mode`, preventing any light-mode flash on reload.

### Unified Error Contract

All API errors return a consistent JSON envelope (`backend/app/errors.py`):

```json
{
  "error": {
    "code": "HostedZoneNotEmpty",
    "message": "The specified hosted zone contains non-required resource record sets and so cannot be deleted.",
    "fields": [
      {
        "field": "values",
        "message": "Enter a valid IPv4 address."
      }
    ]
  }
}
```

- `ApiError` handles domain rules (`400`, `401`, `404`, `409`, `429`).
- FastAPI `RequestValidationError` (`422`) is normalized into `code: "ValidationError"` with dotted/indexed `fields` entries (e.g., `records[2].values`).
- `IntegrityError` maps to `409 Conflict`, and unexpected exceptions return `500 InternalError` without leaking stack traces.
- The frontend `apiFetch` client (`frontend/src/lib/api.ts`) parses this envelope into typed `ApiError` instances so forms map `error.fields` directly onto Cloudscape `FormField` `errorText`.

---

## 3. Database Schema

### Entity-Relationship Diagram

```mermaid
erDiagram
    users ||--o{ sessions : "has"
    users ||--o{ hosted_zones : "owns"
    hosted_zones ||--o{ hosted_zone_vpcs : "associates"
    hosted_zones ||--o{ hosted_zone_tags : "tagged with"
    hosted_zones ||--o{ record_sets : "contains"
    record_sets ||--|{ record_values : "stores lines"

    users {
        INTEGER id PK
        TEXT account_id
        TEXT account_alias
        TEXT username
        TEXT password_hash
        TEXT display_name
        TEXT created_at
    }
    sessions {
        INTEGER id PK
        INTEGER user_id FK
        TEXT token_hash UK
        TEXT expires_at
        TEXT created_at
        TEXT user_agent
    }
    hosted_zones {
        TEXT id PK
        INTEGER owner_id FK
        TEXT name
        INTEGER is_private
        TEXT comment
        TEXT created_by
        TEXT created_at
        TEXT updated_at
    }
    hosted_zone_vpcs {
        TEXT zone_id PK,FK
        TEXT vpc_id PK
        TEXT region
    }
    hosted_zone_tags {
        TEXT zone_id PK,FK
        TEXT key PK
        TEXT value
    }
    record_sets {
        TEXT id PK
        TEXT zone_id FK
        TEXT name
        TEXT type
        INTEGER ttl
        TEXT routing_policy
        TEXT set_identifier
        TEXT routing_config
        INTEGER is_alias
        TEXT alias_target
        TEXT alias_hosted_zone_id
        INTEGER evaluate_target_health
        TEXT health_check_id
        INTEGER is_system
        TEXT created_at
        TEXT updated_at
    }
    record_values {
        INTEGER id PK
        TEXT record_set_id FK
        INTEGER position
        TEXT value
    }
```

### SQL DDL (`migrations/versions/0001_initial.py`)

```sql
CREATE TABLE users (
  id            INTEGER PRIMARY KEY,
  account_id    TEXT NOT NULL,                -- 12-digit mock AWS account id
  account_alias TEXT,
  username      TEXT NOT NULL,
  password_hash TEXT NOT NULL,                -- bcrypt (cost >= 12)
  display_name  TEXT NOT NULL,
  created_at    TEXT NOT NULL,
  UNIQUE(account_id, username)
);

CREATE TABLE sessions (
  id          INTEGER PRIMARY KEY,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash  TEXT NOT NULL UNIQUE,           -- SHA-256 hex digest of raw token
  expires_at  TEXT NOT NULL,
  created_at  TEXT NOT NULL,
  user_agent  TEXT
);
CREATE INDEX ix_sessions_expires ON sessions(expires_at);

CREATE TABLE hosted_zones (
  id           TEXT PRIMARY KEY,              -- 'Z' + 13 uppercase alphanumeric chars
  owner_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name         TEXT NOT NULL,                 -- lowercase FQDN with trailing dot
  is_private   INTEGER NOT NULL DEFAULT 0 CHECK (is_private IN (0,1)),
  comment      TEXT NOT NULL DEFAULT '',
  created_by   TEXT NOT NULL DEFAULT 'Route 53',
  created_at   TEXT NOT NULL,
  updated_at   TEXT NOT NULL
);
CREATE INDEX ix_zones_owner_name ON hosted_zones(owner_id, name);

CREATE TABLE hosted_zone_vpcs (
  zone_id TEXT NOT NULL REFERENCES hosted_zones(id) ON DELETE CASCADE,
  vpc_id  TEXT NOT NULL,
  region  TEXT NOT NULL,
  PRIMARY KEY (zone_id, vpc_id)
);

CREATE TABLE hosted_zone_tags (
  zone_id TEXT NOT NULL REFERENCES hosted_zones(id) ON DELETE CASCADE,
  key     TEXT NOT NULL,
  value   TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (zone_id, key)
);

CREATE TABLE record_sets (
  id                     TEXT PRIMARY KEY,    -- uuid4 hex, opaque URL identifier
  zone_id                TEXT NOT NULL REFERENCES hosted_zones(id) ON DELETE CASCADE,
  name                   TEXT NOT NULL,       -- lowercase FQDN with trailing dot
  type                   TEXT NOT NULL,
  ttl                    INTEGER,             -- NULL when is_alias=1
  routing_policy         TEXT NOT NULL DEFAULT 'simple',
  set_identifier         TEXT NOT NULL DEFAULT '',
  routing_config         TEXT,                -- JSON policy parameters
  is_alias               INTEGER NOT NULL DEFAULT 0 CHECK (is_alias IN (0,1)),
  alias_target           TEXT,
  alias_hosted_zone_id   TEXT,
  evaluate_target_health INTEGER NOT NULL DEFAULT 0,
  health_check_id        TEXT,
  is_system              INTEGER NOT NULL DEFAULT 0,
  created_at             TEXT NOT NULL,
  updated_at             TEXT NOT NULL,
  UNIQUE (zone_id, name, type, set_identifier),
  CHECK ((is_alias = 1 AND ttl IS NULL AND alias_target IS NOT NULL) OR (is_alias = 0 AND ttl IS NOT NULL))
);
CREATE INDEX ix_records_zone_name ON record_sets(zone_id, name);
CREATE INDEX ix_records_zone_type ON record_sets(zone_id, type);

CREATE TABLE record_values (
  id            INTEGER PRIMARY KEY,
  record_set_id TEXT NOT NULL REFERENCES record_sets(id) ON DELETE CASCADE,
  position      INTEGER NOT NULL,
  value         TEXT NOT NULL,
  UNIQUE (record_set_id, position)
);
```

### Design Rationale

- **Normalized `record_values` child table**: Route 53 record sets hold multi-line values (e.g., multiple IPs, MX hosts, or TXT records). Storing one row per value preserves user input order (`position`), supports `selectinload` without N+1 queries, and enables clean SQL `EXISTS` substring filtering across values (`?q=`) without brittle JSON string matching.
- **Opaque `record_sets.id`**: DNS identity in Route 53 is `(zone_id, name, type, set_identifier)`, which includes dots, `*` wildcards, and empty strings that complicate URL routing. An opaque `uuid4` hex primary key keeps REST paths clean (`/records/{rid}`).
- **UTC ISO 8601 `TEXT` timestamps**: SQLite lacks a native timezone-aware `DATETIME` type. Storing canonical UTC `YYYY-MM-DDTHH:MM:SS.ffffffZ` strings guarantees consistent UTC semantics and exact lexicographical sorting.
- **JSON `routing_config` column**: Weighted (`{weight}`), latency (`{region}`), failover (`{failover}`), and geolocation (`{continent, country, subdivision}`) attributes are policy-specific and never indexed or filtered individually in SQL, making a validated JSON column cleaner than sparse nullable columns.
- **SQLite PRAGMAs & Single-Worker Writer**: Every SQLite connection applies `PRAGMA journal_mode=WAL;`, `PRAGMA foreign_keys=ON;`, `PRAGMA busy_timeout=5000;`, and `PRAGMA synchronous=NORMAL;` (`backend/app/db.py`), paired with `--workers 1` in Uvicorn to prevent write-lock contention.
- **Transactional cross-row DNS invariants**: Enforced atomically in `backend/app/services/records.py`: CNAME exclusivity (no CNAME alongside other types at the same name, no CNAME at zone apex), simple `(name, type)` uniqueness vs `set_identifier` uniqueness for non-simple policies, zone-boundary enforcement (`NameOutsideZone`), and protection of `is_system` apex `NS`/`SOA` records from deletion or name/type mutation.

---

## 4. API Overview

All API endpoints live under `/api/v1` and accept/return JSON (except BIND/JSON download responses). Every endpoint except `/api/v1/auth/login` and `/api/v1/health` requires a valid `r53_session` cookie.

### Endpoint Summary

| Method & Path | Purpose | Key Query Params / Notes |
|---|---|---|
| `POST /api/v1/auth/login` | Authenticate user & set `r53_session` cookie | Body `{account, username, password, remember}`; returns `{user}` or `401 InvalidCredentials` / `429 TooManyRequests` |
| `POST /api/v1/auth/logout` | Invalidate session in DB & clear cookie | Returns `204` (idempotent) |
| `GET /api/v1/auth/session` | Return authenticated user profile | Returns `{user}` or `401` |
| `GET /api/v1/hostedzones` | List hosted zones for current user | `q`, `type=public\|private`, `name`, `sort=name\|type\|record_count\|created_by\|comment\|id`, `order=asc\|desc`, `page`, `page_size` (max 100) |
| `POST /api/v1/hostedzones` | Create public or private hosted zone | Body `{name, comment, is_private, vpc?, tags?}`; atomically creates 4 `NS` + 1 `SOA` system records; `400 InvalidDomainName` / `TLDNotAllowed` |
| `GET /api/v1/hostedzones/{zid}` | Get hosted zone detail | Returns zone + `record_count` + `name_servers[]` + `tags[]` + `vpcs[]` |
| `PATCH /api/v1/hostedzones/{zid}` | Update hosted zone description | Body `{comment}` only (`extra="forbid"` -> `422` on other fields) |
| `DELETE /api/v1/hostedzones/{zid}` | Delete hosted zone | `400 HostedZoneNotEmpty` if any non-system record exists |
| `PUT /api/v1/hostedzones/{zid}/tags` | Replace all tags on a hosted zone | Body `[{key, value}]` (max 50 tags, key <= 128 chars, value <= 256 chars) |
| `GET /api/v1/hostedzones/{zid}/records` | List record sets in a zone | `q` (matches name or values), `type` (repeatable: `?type=A&type=AAAA`), `routing_policy`, `alias=yes\|no`, `sort=name\|type\|ttl`, `order`, `page`, `page_size` |
| `POST /api/v1/hostedzones/{zid}/records` | Create a single DNS record set | Validates type, values, TTL, alias, routing policy, and cross-row CNAME/apex rules |
| `POST /api/v1/hostedzones/{zid}/records:batch` | Atomically create multiple record sets | Body `{records: [...]}`; rolls back all on error with `records[i].field` paths |
| `GET /api/v1/hostedzones/{zid}/records/{rid}` | Get a single DNS record set | Returns `RecordSetOut` |
| `PUT /api/v1/hostedzones/{zid}/records/{rid}` | Replace mutable fields of a record set | `name` and `type` are immutable (`400 ImmutableField`) |
| `DELETE /api/v1/hostedzones/{zid}/records/{rid}` | Delete a single record set | `400 RecordSetProtected` for `is_system` apex `NS`/`SOA` |
| `POST /api/v1/hostedzones/{zid}/records:batch-delete` | Atomically delete multiple record sets | Body `{ids: [...]}`; rolls back if any ID is missing or `is_system` |
| `POST /api/v1/hostedzones/{zid}/import` | Parse/import BIND zone file | Query `?mode=skip\|overwrite&dry_run=true\|false`; body `{content}` |
| `GET /api/v1/hostedzones/{zid}/export` | Download zone as BIND or JSON | Query `?format=bind\|json`; sets `Content-Disposition: attachment` |
| `GET /api/v1/meta/vpcs` | List mocked VPCs | Used by private hosted zone creation form |
| `GET /api/v1/meta/alias-targets` | List mocked AWS alias targets | Optional `?type=cloudfront\|elb\|s3\|apigateway` |
| `GET /api/v1/health` | Health check | Unauthenticated; returns `{"ok": true}` |

### HTTP Status Mapping & Error Format

- **Success:** `200 OK`, `201 Created`, `204 No Content`
- **Client / Domain Errors:**
  - `400 Bad Request` — DNS/domain rule errors (`InvalidDomainName`, `TLDNotAllowed`, `HostedZoneNotEmpty`, `RecordSetProtected`, `ImmutableField`, `NameOutsideZone`, `InvalidZoneFile`)
  - `401 Unauthorized` — missing/expired session or `InvalidCredentials`
  - `404 Not Found` — `NoSuchHostedZone`, `NoSuchRecordSet`
  - `409 Conflict` — `RecordSetAlreadyExists`, `ConflictingRecordType`
  - `422 Unprocessable Content` — schema/Pydantic validation (`ValidationError` with `fields`)
  - `429 Too Many Requests` — `TooManyRequests` after 5 failed logins within 5 minutes

### Example `curl` Session

```bash
# 1. Sign in and save the session cookie
curl -sS -c cookies.txt -X POST http://localhost:3000/api/v1/auth/login \
  -H "Content-Type: application/json" \
  -d '{"account":"demo-account","username":"admin","password":"Route53Demo!23","remember":true}'

# 2. Verify active session
curl -sS -b cookies.txt http://localhost:3000/api/v1/auth/session

# 3. Create a public hosted zone
curl -sS -b cookies.txt -X POST http://localhost:3000/api/v1/hostedzones \
  -H "Content-Type: application/json" \
  -d '{"name":"shop.example.com","comment":"Storefront DNS","is_private":false,"tags":[{"key":"env","value":"prod"}]}'

# 4. Create an A record in the zone (replace Z... with returned zone id)
curl -sS -b cookies.txt -X POST http://localhost:3000/api/v1/hostedzones/Z0123456789EXA/records \
  -H "Content-Type: application/json" \
  -d '{"name":"shop","type":"A","routing_policy":"simple","ttl":300,"values":["192.0.2.100","192.0.2.101"]}'
```

---

## 5. Features, Bonus Coverage & Keyboard Shortcuts

### Core Assignment Checklist

- [x] Mocked AWS IAM sign-in (`/login`) with account ID or alias, username, password, **Remember me**, and persistent server-side sessions
- [x] Hosted Zones management: list, search (`PropertyFilter`), filter by type, sort, paginate, create (public & private with VPC association and tags), edit description, manage tags, delete with confirmation guard (`delete`) and non-empty protection
- [x] DNS Record Sets management: create, quick multi-record create, edit, delete, search by name/value, filter by record type / routing policy / alias, paginate, and sort
- [x] Full per-type DNS validation & normalization for **`A`**, **`AAAA`**, **`CNAME`**, **`TXT`**, **`MX`**, **`NS`**, **`PTR`**, **`SRV`**, **`CAA`** (plus optional **`SPF`** and **`NAPTR`**)
- [x] Cloudscape Design System UI: top navigation bar, collapsible Route 53 side navigation, breadcrumbs, flashbars, modals, preferences, loading/empty/error states
- [x] Coming-soon placeholder pages for non-core Route 53 sections (Dashboard, Health checks, Profiles, CIDR collections, Traffic flow, Domains, Resolver, DNS Firewall)

### Bonus Features Implemented

- **BIND Zone File Import (`POST .../import`)**: Powered by `dnspython` (`$ORIGIN`, `$TTL`, multi-line parentheses, comments, relative names), with `dry_run` preview diffs, `skip` / `overwrite` conflict modes, and line-numbered error reporting.
- **BIND & JSON Export (`GET .../export`)**: Exports aligned BIND zone files (with automatic >255-byte TXT chunking) or structured JSON snapshots.
- **Dark Mode & Compact Density**: Persistent Light / Dark / System theme and Comfortable / Compact density via top-bar account settings with zero-flash pre-paint initialization.
- **Bulk Operations**: Multi-row record selection with atomic bulk delete (`:batch-delete`) and multi-card quick record creation (`:batch`).
- **Routing Policies & Alias Targets**: Support for `simple`, `weighted`, `latency`, `failover`, `geolocation`, and `multivalue` routing policies alongside AWS Alias toggles (`A`, `AAAA`, `CNAME`) backed by mocked CloudFront / ELB / S3 / API Gateway targets.
- **Keyboard Shortcuts**: Context-aware shortcuts disabled automatically while typing in inputs/textareas.

### Keyboard Shortcuts

| Shortcut | Action |
|---|---|
| `/` | Focus table filter input |
| `c` | Create resource in current view (hosted zone or record) |
| `g` then `h` | Navigate to Hosted zones |
| `?` | Open Keyboard shortcuts help modal |
| `Alt + S` | Focus global search input in top navigation |

---

## 6. Decisions Log

1. **Kept Next.js 16 + React 19 (`16.5.1` / `19.3.1`)**: The Phase 1 empirical Playwright gate verified Cloudscape `3.0.1439` renders with zero hydration or `useLayoutEffect` console errors, avoiding a React 18 / Next 15 downgrade.
2. **Same-origin `/api/:path*` rewrite proxy + single container**: Running Next.js standalone and FastAPI behind one origin eliminates CORS complexity and third-party cookie rejection across browsers.
3. **Path-based Next.js routes instead of hash routes**: Uses clean App Router paths (`/route53/v2/hostedzones/:zid`) rather than the AWS Console's legacy hash fragments while preserving Route 53 URL prefixes.
4. **Opaque `record_sets.id` primary keys**: Uses `uuid4` hex IDs instead of encoding `(name, type, set_identifier)` in REST URLs.
5. **Single Uvicorn worker (`--workers 1`) + SQLite WAL**: Prevents SQLite `database is locked` errors under concurrent writes while still serving fast async/queued reads.
6. **`useSyncExternalStore` stores over Zustand**: Tiny zero-dependency React 19 external stores handle Flashbar items (`lib/flash.ts`) and theme/density (`lib/theme.ts`).
7. **Auto-quoting bare TXT values**: Matches Route 53 console ergonomics by quoting unquoted single-segment TXT inputs while validating quoted multi-chunk strings against 255-char chunk / 4000-char total limits.
8. **Mocked AWS resource lists & in-memory rate limiting**: VPCs (`/meta/vpcs`) and Alias targets (`/meta/alias-targets`) are static mock catalogs; login throttling (`5` failures / `5` min) uses an in-memory sliding window suited for single-instance deployment.

---

## 7. Known Limitations

- **No live DNS resolution or propagation**: Records are persisted and validated in SQLite only; no authoritative UDP/TCP DNS server (`port 53`) is exposed, and `NS` delegation sets are simulated.
- **Mocked AWS console integrations**: IAM/account management, billing, CloudShell, notifications, region switching, DNSSEC signing, query logging, Test record, Health checks, Traffic flow policies, Domains, Profiles, CIDR collections, Resolver, and DNS Firewall are UI placeholders or mocked responses.
- **UI copy verification (`UNVERIFIED-UI`)**: Phase 0 live AWS Route 53 Console screenshot capture was skipped (no live AWS console capture assets in `docs/reference/`). Recalled console microcopy, button phrasing, and navigation labels are marked with `// UNVERIFIED-UI` comments in `frontend/src/` for future visual verification against a live AWS account.
