# agent53-frontend

Next.js 16 (App Router, TypeScript strict) frontend for the AWS Route 53 console clone, built with the [Cloudscape Design System](https://cloudscape.design/). It talks to the FastAPI backend through a Next.js rewrite: browser requests to `/api/:path*` are proxied to `BACKEND_URL`, so the session cookie stays first-party.

## Requirements

- Node.js 20+ (verified on Node 22/24)
- npm

## Local development

```bash
npm ci
cp .env.example .env.local   # optional; defaults to http://127.0.0.1:8000
npm run dev
```

Open <http://localhost:3000>. Start the backend on port `8000` first (see the `agent53-backend` repository).

Demo credentials (when the backend seeds demo data):

| Field | Value |
|---|---|
| Account ID | `123456789012` |
| IAM user | `admin` |
| Password | `Route53Demo!23` |

## Environment variables

| Variable | Default | Description |
|---|---|---|
| `BACKEND_URL` | `http://127.0.0.1:8000` | Backend origin used by the `/api/:path*` rewrite |
| `NEXT_PUBLIC_SHOW_DEMO_HINT` | `true` | Show the demo credentials banner on `/login` (build-time) |
| `PORT` | `3000` | Port for `next start` / the standalone server |

## Scripts

| Script | Purpose |
|---|---|
| `npm run dev` | Development server |
| `npm run build` | Production build (`output: "standalone"`) |
| `npm start` | Start the production server |
| `npm run lint` | ESLint |
| `npm test` | Vitest unit tests |
| `npm run test:e2e` | Playwright end-to-end tests |

## Deploy on Vercel

1. Push the repository to GitHub (already configured).
2. In Vercel, **Add New → Project**, import `agent53-frontend`; the Next.js preset is detected automatically.
3. Add the environment variable `BACKEND_URL` pointing to the deployed backend
   (for example `https://agent53-backend.onrender.com`). Set it for **Production**,
   **Preview**, and **Development** as needed.
4. Optionally set `NEXT_PUBLIC_SHOW_DEMO_HINT=false` to hide the demo credentials banner.
5. Deploy. Because API calls are proxied through the frontend domain, no CORS or
   cross-site cookie configuration is required.

> On Vercel the Next.js rewrite runs server-side, so `BACKEND_URL` must be available at
> build time. After changing it, redeploy the project.

## CI/CD

`.github/workflows/ci.yml` runs ESLint, `tsc`, Vitest, and `next build`, then
starts the backend (checked out from `agent53-backend`) and runs the Playwright
E2E + axe suite against a seeded SQLite database. On pushes to `main`, it deploys
to Vercel production after all checks pass.

Required repository secret:

| Secret | Where to get it |
|---|---|
| `VERCEL_TOKEN` | Vercel → Settings → Tokens |

The Vercel org/project IDs are set in the workflow `env` block.

## Backend

The API lives in the companion repository `agent53-backend` (FastAPI + SQLite/Postgres).
