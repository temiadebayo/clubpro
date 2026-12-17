# Club Pro

**One platform. Independent club operations. Connected member experiences.**

Club Pro is a multi-tenant vertical SaaS operating platform for private clubs and membership-based organisations, jointly owned by **Movo Labs** (Technical Partner) and **Afrizz International** (Commercial Partner).

---

## Architecture & Core Capabilities (R0–R3 Pilot MVP)

- **Multi-Tenant Control Plane (`/ops`)**: Provision clubs, configure SaaS plans (`CORE`, `PROFESSIONAL`, `ENTERPRISE`) and module entitlements, manage lifecycle states (`PILOT_TRIAL`, `ACTIVE`, `PAST_DUE`, `RESTRICTED`, `SUSPENDED`, `OFFBOARDING`, `ARCHIVED`), issue Club Pro SaaS invoices on a separate ledger (`CPINV-*`), and enter time-bounded, ticket-logged support sessions.
- **PostgreSQL Row-Level Security (`src/db/rls.sql`)**: All tenant-owned tables enforce `FORCE ROW LEVEL SECURITY` under the non-superuser `clubpro_app` role (`NOBYPASSRLS`) scoped by `app.tenant_id` / `app.scope` inside every transaction (`withTenantContext` / `withPlatformContext`).
- **Membership & Onboarding (`/club/members`)**: Unique tenant-scoped `Member ID`, configurable categories, profile history, standing transitions, and a 3-step CSV/XLSX import pipeline with preview, duplicate/error validation, and batch reconciliation.
- **Subscriptions & Renewals (`/club/subscriptions`)**: Category-based plans, immutable historical fee snapshots, reminder sweeps (supporting 30-day / weekly / daily cadences when club-approved), configurable grace periods (e.g., 48h when approved), and audited exemptions/waivers/extensions.
- **Payments & Verification (`/club/finance`)**: Unique payment references, Paystack + HMAC-SHA512 signed sandbox webhook verification with webhook event idempotency, dual-control offline payment recording vs. finance verification, digital receipts (`RCP-*`), refunds/reversals, and CSV/XLSX reconciliation exports.
- **Access Control (`/club/access`)**: Distinct separation of member standing, subscription status, access eligibility, and vendor synchronization state (`SYNCED`, `SYNC_FAILED`, `MANUAL_FALLBACK`, `NOT_MAPPED`), plus time-bounded manual overrides and retryable exception queues.
- **Hospitality & Bar Operations (`/club/hospitality`, `/club/waiter`, `/club/barman`)**: Tablet-first Waiter and Barman workspaces, sponsored guest ordering, price snapshots at order time, itemised billing, partial payments, configurable credit thresholds with exception approvals, and auditable End-of-Day reconciliation.
- **Member Self-Service Portal (`/portal`)**: Member-scoped dashboard, subscription renewal checkout, payment history, printable digital receipts, active bar tabs & bill closure requests, in-app notifications, and self-editable contact details.
- **Immutable Audit Trail (`/club/audit`)**: Append-only `audit_logs` protected at the PostgreSQL role and trigger level (`BEFORE UPDATE OR DELETE`).

---

## Quick Start (Zero-Setup Local Dev)

By default (with `DATABASE_URL` unset), Club Pro runs on an embedded persistent PostgreSQL engine (`@electric-sql/pglite`) stored in `./.data/pglite`.

```bash
pnpm install
pnpm db:setup
pnpm dev
```

Open [http://localhost:3000](http://localhost:3000) and visit `/login` to use any of the seeded quick-fill personas (default password: `ClubPro2026!`).

### Optional: External PostgreSQL via Docker Compose

```bash
docker compose up -d
# Set DATABASE_URL=postgresql://clubpro:clubpro_dev_password@localhost:5432/clubpro
pnpm db:setup
pnpm dev
```

---

## Seeded Pilot Accounts (`ClubPro2026!`)

- **Platform Control Plane (`/ops`)**: `ops@clubpro.ng`, `billing@clubpro.ng`, `support@clubpro.ng`
- **Tenant 1 — Ikeja Golf Club (`ikeja-golf-club`, Pilot Trial, All Modules)**:
  - Staff: `gm@ikejagolf.ng`, `membership@ikejagolf.ng`, `finance@ikejagolf.ng`, `access@ikejagolf.ng`, `baradmin@ikejagolf.ng`, `waiter@ikejagolf.ng`, `barman@ikejagolf.ng`
  - Member Portal: `adewale.balogun@example.ng`, `ngozi.eze@example.ng`
- **Tenant 2 — Victoria Island Country Club (`vi-country-club`, Core Plan — Hospitality & Access Disabled)**:
  - Admin: `admin@vicc.ng`
  - Member Portal (`MEM-001` overlap test): `chidi.nwachukwu@example.ng`

---

## Verification & Tests

```bash
pnpm typecheck
pnpm test
pnpm build
```
