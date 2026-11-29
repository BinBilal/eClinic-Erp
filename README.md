# eClinic ERP — Real Environment Architecture & Provisioning Guide

**eClinic ERP** (`MI'AH ICT Solutions`) is a multi-tenant healthcare operations platform consisting of a React + TypeScript + Vite SPA frontend integrated via a YARP API Gateway with 16 isolated .NET 8 / PostgreSQL microservices.

## Frontend Architecture (Real Data Mode)

- **Strict API Integration**: All views connect exclusively to the backend microservices via `VITE_API_BASE_URL` (default `http://localhost:5000`). Hardcoded demo datasets, local state stores, synthetic charts, and sample restore actions have been removed.
- **Authentication & Security**:
  - In-memory JWT Bearer authentication paired with single-flight refresh token rotation.
  - Mandatory `MustChangePassword` gate on first sign-in (`AccountSecurityModal`).
  - Fail-closed tenant isolation: `X-Tenant-Id` is never sent from the browser; tenant scope is derived strictly from signed JWT claims.

## Database Cleanup (Demo to Real Transition)

Before switching an existing database with prior dev/demo records to production:

1. Ensure PostgreSQL tools (`pg_dump`, `pg_restore`, `psql`) are installed and `DATABASE_URL` is exported.
2. Run the backup-verified cleanup script:
   ```bash
   chmod +x scripts/backup-and-cleanup-demo.sh
   ./scripts/backup-and-cleanup-demo.sh
   ```
   This creates a timestamped `pg_dump -Fc` backup under `./backups/`, verifies the archive TOC with `pg_restore --list`, and runs `database/cleanup/01-cleanup-demo-data.sql` inside a single transaction.
   It preserves all schemas, `__EFMigrationsHistory`, `identity.permissions`, system roles (`identity.roles`), `identity.role_permissions`, and `platform_admin.platform_settings` while removing demo users, demo tenants, and synthetic operational records.

## Initial Real Account Provisioning (3 Bootstrap Accounts)

Seeders no longer contain hardcoded emails, demo tenants, or default passwords.
`Identity.Api --seed-reference` seeds only canonical permissions, system roles, and role-permission mappings.

1. Copy the bootstrap configuration template:
   ```bash
   cp .env.bootstrap.example .env.bootstrap
   ```
2. Populate `.env.bootstrap` with the **real** organization names, owner names, emails, phones, cities, addresses, registration numbers, and license numbers for:
   - **Account 1**: Super Admin (`Platform`)
   - **Account 2**: Pharmacy Tenant & Primary Admin (`Pharmacy`)
   - **Account 3**: Pharmaceutical Tenant & Primary Admin (`Pharmaceutical`)
3. Run the idempotent provisioning runner (requires .NET 8 SDK & PostgreSQL):
   ```bash
   chmod +x scripts/provision-initial-accounts.sh
   ./scripts/provision-initial-accounts.sh
   ```
   - Passwords left blank in `.env.bootstrap` are generated via `RandomNumberGenerator` (16-char CSPRNG) and hashed via ASP.NET Core `UserManager<ApplicationUser>`.
   - `MustChangePassword = true` is enforced on every initial account.
   - Temporary handoff credentials are never logged to stdout or stored in source control; if `InitialProvisioning__OutputCredentialsPath` is set, they are written once with owner-only (`0600`) file permissions. Shred/delete that file immediately after delivery.

## Frontend Verification

```bash
npm run lint
npm run build
npx tsx --test src/core/__tests__/coreClient.test.ts
```

## Backend Build & Test (Requires .NET 8 SDK + PostgreSQL 16)

```bash
dotnet test backend/eClinic.sln
```
