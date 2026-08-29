# Glass Ledger

Multi-tenant stock and worker-production management for plain and decorated
glass bangles. Stock is maintained as an auditable double-entry ledger, with
pieces as the canonical quantity unit.

## Stack

- React, Vite and TypeScript
- Node.js, Express and TypeScript
- MySQL 8 and Prisma
- npm workspaces

## Project structure

```text
apps/
  api/   Express API and Prisma schema
  web/   React application
```

## Local setup

1. Install Node.js 20 or newer and MySQL 8.
2. Run `npm install`.
3. Copy `apps/api/.env.example` to `apps/api/.env`.
4. Update `DATABASE_URL` with local MySQL credentials.
5. Run `npm run db:migrate`.
6. Run `npm run dev`.

The web app runs at `http://localhost:5173` and the API health endpoint is
`http://localhost:4100/api/health`.

## Authentication

- `POST /api/auth/register` creates an isolated tenant and owner account.
- `POST /api/auth/login` uses business code, phone number and password.
- `POST /api/auth/refresh` rotates the HttpOnly refresh-token session.
- `POST /api/auth/logout` revokes the current session.
- `GET /api/auth/me` requires a bearer access token.

Access tokens expire after 15 minutes. Refresh sessions expire after 30 days
and are stored as SHA-256 hashes in MySQL.

## Master data

Authenticated businesses can manage categories, designs, sizes, colors,
packing types, workers and production stages through `/api/masters`. Records
are tenant-scoped and are disabled rather than permanently deleted so future
stock history remains valid.

New tenants receive standard sizes, 72/62/50/40-ganda packing types and
Cutting/Jointing/Folding stages as editable defaults.

## Reports

The authenticated `/api/reports` module provides real dashboard metrics,
current design/size/color stock, worker pending, daily production, rejection
movements and ledger history for a selected date range. Excel export creates a
dependency-free multi-sheet SpreadsheetML workbook that opens directly in
Microsoft Excel.

## Decorated bangles

Plain stock can be converted into a decorated design/size/color through a
balanced ledger transaction. Plain input is consumed from the warehouse,
decorated output is added, and the difference is recorded as conversion
wastage in rejected stock. Decorated products can then use the same worker
issue/receive workflow as plain products. Conversion yield and wastage are
available in reports and Excel export.

## Stock invariants

- All ledger quantities are positive integer pieces.
- Every transfer posts equal OUT and IN quantities.
- Only POSTED transactions affect balances.
- Posted transactions are corrected by reversal, never edited or deleted.
- Tenant identity comes from the authenticated session, never the request body.

## SaaS account controls

- New businesses receive a 30-day Basic trial.
- Basic, Standard and Business plans enforce limits of 2, 5 and 15 users.
- Owner, Manager, Operator and Viewer roles provide server-side permissions.
- Owners can manage tenant settings, users and plan preference from the account
  screen. Account and security changes are written to the audit trail.
- Plan preference does not collect money or activate a paid subscription.
  Connect a payment gateway and webhook before enabling customer billing.

## Production deployment

1. Copy `.env.production.example` to `.env.production` and replace every secret.
2. Point `WEB_ORIGIN` to the final HTTPS application URL.
3. Run `docker compose --env-file .env.production -f docker-compose.prod.yml up -d --build`.
4. Put the web container behind Cloudflare, Caddy or a host reverse proxy that
   provides HTTPS. Do not launch publicly over plain HTTP.
5. Run `scripts/backup-mysql.sh` daily with cron and copy backups to separate
   object storage. Test a restore before onboarding paying customers.

The API container applies committed Prisma migrations before starting. MySQL
data is stored in the named `mysql_data` Docker volume.
