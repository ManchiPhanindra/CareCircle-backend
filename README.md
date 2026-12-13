# CareCircle Backend

Production-oriented Node.js + TypeScript + Express 5 backend for **CareCircle**, a family medicine management, reminder, and adherence tracking system.

> **Scope notice:** CareCircle is a medicine reminder and tracking application, not a medical diagnosis or medical advice system. There is no AI implementation inside this backend; Claude communicates via the authenticated MCP service interface.

---

## Tech Stack

- **Runtime & Language:** Node.js (ESM) + TypeScript (strict mode)
- **Framework:** Express 5 (`express@5.3.0`)
- **Database & ORM:** Neon PostgreSQL + Prisma 7 (`prisma@7.10.1`, `@prisma/adapter-neon@7.10.1`, configured via `prisma7.config.ts`)
- **Authentication:** Clerk (`@clerk/express`) + scoped SHA-256 hashed Parent Access Tokens
- **Validation & Docs:** Zod v4 + OpenAPI 3.1 / Swagger UI at `/api/docs`
- **Background Jobs & Email:** Trigger.dev (`@trigger.dev/sdk/v3`) + Resend (`resend`)
- **Logging & Security:** Pino, Helmet, CORS, `express-rate-limit`, Audit Logging
- **MCP Integration:** Official `@modelcontextprotocol/sdk` (`McpServer`, `StreamableHTTPServerTransport`, `StdioServerTransport`)
- **Testing:** Vitest + Supertest

---

## Setup Instructions

1. **Install dependencies:**
   ```bash
   cd backend
   npm install
   ```

2. **Configure environment variables:**
   Copy `.env.example` to `.env` and populate your real credentials:
   ```bash
   cp .env.example .env
   ```
   Required variables for full operation:
   - `DATABASE_URL` — Neon PostgreSQL connection string (`?sslmode=require`)
   - `CLERK_PUBLISHABLE_KEY` / `CLERK_SECRET_KEY` — Clerk application keys
   - `RESEND_API_KEY` / `EMAIL_FROM` — Resend API key & verified sender
   - `TRIGGER_SECRET_KEY` — Trigger.dev project secret key
   - `MCP_SERVICE_TOKEN` — Long random secret (32+ chars) for the MCP server
   - `APP_BASE_URL` — Frontend base URL for generating parent confirmation links
   - `CORS_ORIGIN` — Comma-separated allowed frontend origins (e.g. `http://localhost:3000`)

3. **Generate Prisma Client & apply migrations to Neon PostgreSQL:**
   ```bash
   npx prisma generate
   npx prisma migrate deploy
   ```
   *(For new schema changes in development: `npx prisma migrate dev --name <migration_name>`)*

---

## Commands to Run Locally

```bash
# Development server (hot reload via tsx)
npm run dev

# Type checking
npm run typecheck

# Production build
npm run build

# Start compiled server
npm start

# Run test suite (Vitest + Supertest)
npm test

# Start Trigger.dev worker locally
npx trigger.dev@latest dev

# Start MCP stdio server (for local MCP clients)
MCP_ACTOR_USER_ID=<carecircle_user_or_clerk_id> npm run mcp:stdio
```

---

## API Documentation & Endpoints

- **Swagger UI:** `http://localhost:4000/api/docs`
- **OpenAPI JSON:** `http://localhost:4000/api/docs.json`
- **Health Check:** `GET /health` and `GET /api/v1/health` (add `?checkDb=true` to probe PostgreSQL)

Base URL: `/api/v1`

### Users (Clerk Auth)
- `GET /users/me`
- `GET /users/me/profile`
- `PATCH /users/me/profile`

### Care Recipients & Dashboard (Clerk Auth)
- `POST /people`
- `GET /people`
- `GET /people/:personId`
- `PATCH /people/:personId`
- `DELETE /people/:personId`
- `GET /people/:personId/dashboard`

### Family Contacts (Clerk Auth)
- `POST /people/:personId/contacts`
- `GET /people/:personId/contacts`
- `PATCH /contacts/:contactId`
- `DELETE /contacts/:contactId`

### Medicines & Schedules (Clerk Auth)
- `POST /people/:personId/medicines`
- `GET /people/:personId/medicines`
- `GET /medicines/:medicineId`
- `PATCH /medicines/:medicineId`
- `DELETE /medicines/:medicineId`
- `POST /medicines/:medicineId/schedules`
- `GET /medicines/:medicineId/schedules`
- `PATCH /schedules/:scheduleId`
- `DELETE /schedules/:scheduleId`

### Dose Tracking (Clerk Auth)
- `GET /people/:personId/doses/today`
- `GET /people/:personId/doses`
- `GET /people/:personId/doses/history`
- `GET /doses/:doseId`
- `POST /doses/:doseId/confirm`
- `POST /doses/:doseId/skip`

### Appointments, Vitals, Reports & Refills (Clerk Auth)
- `POST /people/:personId/appointments`
- `GET /people/:personId/appointments`
- `PATCH /appointments/:appointmentId`
- `DELETE /appointments/:appointmentId`
- `POST /people/:personId/vitals`
- `GET /people/:personId/vitals`
- `GET /people/:personId/reports/adherence`
- `GET /people/:personId/reports/weekly`
- `GET /people/:personId/reports/monthly`
- `GET /people/:personId/reports/export?format=csv|json`
- `POST /medicines/:medicineId/refills`
- `GET /people/:personId/refills`
- `PATCH /refills/:refillId`

### Parent Access (Token-Scoped, No Parent Account Required)
- `POST /people/:personId/parent-access` *(Clerk Auth — mints token, stores SHA-256 hash only)*
- `DELETE /people/:personId/parent-access/:tokenId` *(Clerk Auth — revokes token)*
- `GET /parent/:token`
- `GET /parent/:token/doses/today`
- `POST /parent/:token/doses/:doseId/confirm`
- `POST /parent/:token/doses/:doseId/skip`

---

## MCP Integration Specifications

All MCP endpoints require:
- `X-MCP-Token: <MCP_SERVICE_TOKEN>` (or `Authorization: Bearer <MCP_SERVICE_TOKEN>`)
- `X-MCP-Actor-User-Id: <CareCircle userId or Clerk userId>`

Available endpoints & MCP tools (`POST /api/v1/mcp/rpc` for Streamable HTTP MCP, or direct controlled tool routes):
1. `POST /api/v1/mcp/tools/create_care_plan` — Creates medicines in `DRAFT` (`isVerified: false`) state with schedules; reminders remain inactive until human confirmation (`PATCH /api/v1/medicines/:medicineId`).
2. `POST /api/v1/mcp/tools/update_medicine` — Updates medicine details and supersedes future schedules while preserving historical dose logs.
3. `POST /api/v1/mcp/tools/add_appointment` — Schedules an appointment for an authorized care recipient.
4. `POST /api/v1/mcp/tools/log_vitals` — Records vital measurements with units and timestamps.
5. `POST /api/v1/mcp/tools/get_adherence_report` — Returns weekly, monthly, or custom adherence reports.

---

## Connecting the Frontend

1. Set `CORS_ORIGIN` in `backend/.env` to your Next.js origin (e.g. `http://localhost:3000`).
2. Send the Clerk session token from the frontend on all family routes:
   ```http
   Authorization: Bearer <clerk_session_jwt>
   ```
3. For parent confirmation pages (`/parent/:token` on the frontend), call:
   - `GET /api/v1/parent/:token`
   - `POST /api/v1/parent/:token/doses/:doseId/confirm`
   - `POST /api/v1/parent/:token/doses/:doseId/skip`
4. All responses follow a consistent envelope:
   - Success: `{ "success": true, "data": ..., "requestId": "..." }`
   - Error: `{ "success": false, "error": { "code": "...", "message": "...", "details": ... }, "requestId": "..." }`

---

## Deployment Instructions

1. **Neon PostgreSQL:** Provision a Neon database and copy the pooled/direct TLS connection string (`?sslmode=require`) into `DATABASE_URL`.
2. **Database Migrations:** Run `npx prisma generate && npx prisma migrate deploy` during your release/build step.
3. **API Server (Render / Railway / Fly.io / Node host):**
   - Build command: `npm ci && npx prisma generate && npm run build`
   - Start command: `npm start` (`node dist/server.js`)
   - Set `NODE_ENV=production`, `PORT`, `DATABASE_URL`, `CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY`, `RESEND_API_KEY`, `EMAIL_FROM`, `TRIGGER_SECRET_KEY`, `MCP_SERVICE_TOKEN`, `APP_BASE_URL`, `CORS_ORIGIN`.
4. **Trigger.dev Background Jobs:** Deploy scheduled reminder/sweep tasks with `npx trigger.dev@latest deploy` using `trigger.config.ts`.

