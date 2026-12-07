# KSD Auto Blog Platform

Internal content platform for Khao Sok Discovery.

## Architecture

- Backend: Node.js + TypeScript + Express
- Database: PostgreSQL + Prisma
- Frontend: Vue 3 + Vite + Pinia + Vue Router + Axios

The existing Express API remains the source of truth. The Vue application lives in `frontend/` and talks to the backend through Vite's development proxy.

## Local development

### 1. Start PostgreSQL

```bash
npm run db:up
```

### 2. Start the backend

Use Node.js 22.12.0 or later. The backend defaults to port `3000`.
For local functional testing, point `DATABASE_URL` at the isolated database and set
`SCHEDULER_ENABLED=false` before starting the API. The startup log indicates
whether the worker started.

```bash
npm run dev
```

`SCHEDULER_ENABLED` accepts exactly `true` or `false`. Omitting it preserves the
enabled worker behavior. The example environment file disables it for local use.
The switch only controls the worker. Manual AI and WordPress actions still use
configured credentials, so use mocks or sandbox services for those operations.

### 3. Install and start the Vue frontend

```bash
cd frontend
npm install
npm run dev
```

Open:

```text
http://localhost:5173/login
```

Vite proxies `/api` and `/health` to `http://localhost:3000`.

## Production deployment

Use Node.js 22.16.0 for both Railway services (minimum supported version
22.12.0). Configure the backend build, pre-deploy, and start commands in that
order. Set the backend Healthcheck Path to `/health`.

```sh
# Build (repository root)
npm ci
npm run db:generate
npm run build

# Pre-deploy (with the target DATABASE_URL)
npx --no-install prisma migrate deploy

# Start after pre-deploy succeeds
npm start
```

Keep the locked Prisma CLI available in the pre-deploy image. It is a development
dependency, so a production-only dependency install may omit it. Keep
`prisma migrate dev`, `prisma migrate reset`, and `npm run db:seed` out of the
production pipeline.

Set the frontend service root to `frontend/` and define this variable in its
build environment:

```sh
VITE_API_URL=https://autoblog-kds.up.railway.app/api
```

Run `npm ci` and `npm run build` there. The build requires an absolute HTTPS
backend URL ending in `/api`. Vite embeds it in the bundle, so changing the
variable requires rebuilding. The browser calls that backend directly.
The backend's existing CORS policy allows the frontend origin and bearer
authorization headers.

Serve `frontend/dist` with an SPA fallback for routes such as `/articles/:id`.
If using the existing Vite preview start command on Railway, run
`npm run preview -- --port "$PORT" --strictPort`. Preview has no backend proxy
and accepts the frontend hostname and Railway's `healthcheck.railway.app`.
Set the frontend Healthcheck Path to `/`, which serves the frontend without a
backend request. The localhost `/api` and `/health` proxies are used by the
Vite development server. Smoke-test sign-in separately after building.

In Railway, verify the release branch, service roots, Node version, commands,
backend `PORT`, `NODE_ENV`, `DATABASE_URL`, `JWT_SECRET`, and `ENCRYPTION_KEY`.
Keep the existing encryption key for stored WordPress credentials. Verify
`GEMINI_API_KEY` and model settings if using AI, and decide when to enable
`SCHEDULER_ENABLED`. Review due and in-progress jobs before enabling it.
The HTTP health endpoint does not check database connectivity. Confirm a
database-backed request during the rollout.

## Administrator operations

### Recover a pending WordPress operation

1. Record the article, its configured WordPress site, saved WordPress post ID
   if present, and its expected slug. Keep the site's URL and credentials
   stable until the outcome is known. Before planned restarts or cutovers,
   stop new scheduled work, let active operations drain, and review pending
   articles. Disabling the scheduler does not block manual publish requests.
2. For `PUBLISHING`, look up the exact saved post ID on the configured WordPress
   site. Verify its title, slug, and status in WordPress. If published, use
   **Reconcile WordPress Status** in AutoBlog. The retry reads that same post
   and records its status locally. If it is still a draft, wait for any in-flight
   request to finish and investigate the timeout. If an authorized admin
   confirms publication is intended, verify the content and publish that
   existing post in WordPress before reconciling it in AutoBlog.
3. For a pending draft without a post ID, look for one draft with the
   recovery slug `autoblog-draft-<article-id>` on the configured site. Verify
   its identity and status, then choose **Recover WordPress Draft**. If the
   slug changed, several posts match, the post is no longer a draft, or no
   result can be verified, stop and investigate WordPress history and the
   request logs. Do not create a replacement or clear the reservation while
   the outcome is uncertain. Escalate verified exceptions for a reviewed
   reconciliation.

AutoBlog reserves the operation in PostgreSQL and reconciles by post ID or
draft slug. WordPress and PostgreSQL do not share a transaction. An interruption
after reservation can leave no remote request, and a timeout can leave one
in flight. External edits, slug changes, multiple workers, or changes to
site credentials can complicate reconciliation. The recovery path avoids
blind retries and does not guarantee exactly-once remote side effects. Avoid
rolling back to a build that ignores pending states until those items are
reconciled. Rolling back AutoBlog does not reverse WordPress changes.
Keep the additive database migrations in place for a code rollback. A build
from before token versioning can accept revoked sessions, so plan a forced
sign-in if reverting to that build.

### Accounts and System Logs

Update 1.1 serves Khaosok Discovery only. Authorized ADMIN and DEVELOPER
accounts can read the global System Logs. EDITOR accounts cannot. Add and
verify company-level isolation in storage and queries before onboarding
another company.

Before rollout, confirm a designated DEVELOPER account is active and belongs
to the intended company. After migration and cutover, verify access by
signing in and opening Websites and System Logs. An existing authorized
DEVELOPER can provision a designated account through User Management. If none
exists, have an authorized administrator create a dedicated named account
with a strong unique password through the supported user-creation flow.
Confirm the account ID and company, then have the production database
administrator make a reviewed, audited role change for that one account
and revoke its existing sessions. Verify the role and log in again before
depending on the account for rollout. Avoid bulk promotion and production
seeding.

## Vue routes

- `/login`
- `/dashboard`
- `/generate`
- `/articles`
- `/articles/:id`
- `/websites`
- `/project-progress`
- `/system-logs`
- `/settings`

## Phase 2 status

Phase 2 development is prepared but is not complete until both real KSD WordPress websites:

1. pass Test Connection
2. create a real Draft post successfully

AI providers are intentionally not connected yet. Phase 3 begins after the WordPress acceptance tests pass.
