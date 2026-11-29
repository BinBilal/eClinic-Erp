# eClinic ERP — Day 1 Repository Audit

**Date:** 2026-11-28  
**Project:** eClinic ERP (`eClinic by MI'AH ICT Solutions`)  
**Target Repository:** `https://github.com/BinBilal/eClinic-Erp`

---

## 1. Existing Workspace Inspection

During consolidation and Real Data Mode transition, all React + TypeScript + Vite frontend files are contained inside `frontend/`:

- **Entry & Build Files (`frontend/`):**
  - `frontend/index.html` — Official title (`eClinic ERP — MI'AH ICT Solutions`), Google Fonts (`Plus Jakarta Sans`, `DM Sans`, `JetBrains Mono`).
  - `frontend/package.json` & `frontend/package-lock.json` — React `19.0.1`, Vite `8.3.0`, Tailwind CSS `4.3.3`, `lucide-react`, `motion`, `express`, TypeScript `7.0.2`.
  - `frontend/vite.config.ts` — Vite + Tailwind v4 configuration + `frontend/src/assets` copy plugin.
  - `frontend/tsconfig.json` & `frontend/.env.example`.
- **Frontend Source (`frontend/src/`):**
  - `frontend/src/App.tsx` — Route/workspace switcher across Public Website, Login, Super Admin Dashboard, Pharmacy Admin Dashboard, and Pharmaceutical Admin Dashboard.
  - `frontend/src/experiences/public/PublicWebsite.tsx` — Complete Somali public website (Home, About Us, Features, Solutions, Contact Us, Apply Now, Application Status, Privacy Policy, Terms & Conditions).
  - `frontend/src/experiences/auth/LoginView.tsx` — Live API login screen and mandatory first-login password change flow.
  - `frontend/src/experiences/super-admin/SuperAdminDashboard.tsx` — Platform Overview, Applications, Tenants, Pharmacy Accounts, Pharmaceutical Accounts, Account Management, Reports, Notifications, Audit Logs, File Management, System Configuration, Settings, Recently Actions.
  - `frontend/src/experiences/pharmacy/PharmacyDashboard.tsx`, `PharmacyPosView.tsx`, `LaboratoryModule.tsx` — Full Pharmacy operations, POS, Laboratory Diagnostics + WhatsApp sharing workflow, Finance Overview (3 independent charts + shared top-right filter above Pipeline), Recently Actions.
  - `frontend/src/experiences/pharmaceutical/PharmaceuticalDashboard.tsx`, `PharmaceuticalSalesView.tsx` — Full Pharmaceutical operations, dedicated Sales & POS module, Finance Overview (3 independent charts + shared top-right filter above Pipeline), Recently Actions.
  - `frontend/src/components/ui/` — `DashboardShell.tsx` (centered official eClinic logo, Light/Dark themes), `Logo.tsx`, `FinanceOverviewCard.tsx`, `RecentlyActionsCard.tsx`, `KpiCard.tsx`, `DataTable.tsx`, `DeleteConfirmModal.tsx`, `Charts.tsx`, `NexoraWidgets.tsx`, `Modal.tsx`, `StatusLabel.tsx`, `ThemeToggle.tsx`.
  - `frontend/src/components/erp/` — Reusable CRUD tables & modals (`CatalogAndInventoryViews.tsx`, `PartnersAndPurchasesViews.tsx`, `FinanceExpensesReportsViews.tsx`).
  - `frontend/src/core/` — Typed API client, 16-microservice SDK wrappers, AuthContext, ProtectedRoute, RBAC permissions, and core unit tests (`frontend/src/core/__tests__/coreClient.test.ts`).
  - `frontend/src/store/themeStore.tsx`, `frontend/src/types/erp.ts`.

---

## 2. Preserved Code & Structural Decision

- **Existing Frontend Preserved:** All existing working UI modules, branding (`#1E396A` Navy, `#F05D21` Orange, `#396BA4` Secondary Blue, `#FFFFFF`, `#F4F6F9`), Somali public website copy, English dashboards, 3-chart Finance Overview layout, and centered sidebar logo are preserved intact.
- **Clean Monorepo Separation:** All frontend source, assets, tests, and config live under `frontend/`, separated from `backend/`, `database/`, `infrastructure/`, `scripts/`, and `docs/`. Root `package.json` acts solely as a zero-dependency workspace script delegator to `frontend/`.

---

## 3. Environment Blockers Recorded Honestly (Day 1)

Inspection of the container runtime (`Debian GNU/Linux 12`, `Node v22.23.5`) confirmed the following missing host tools:

1. **`.NET SDK (dotnet)` is not installed** (`sh: 1: dotnet: not found`).
   - *Impact:* `dotnet restore`, `dotnet build backend/eClinic.sln`, `dotnet test`, and `dotnet ef migrations add` cannot be executed inside this Node-only sandbox.
2. **PostgreSQL (`psql` / server) is not installed** (`sh: 1: psql: not found`).
   - *Impact:* Live PostgreSQL database connectivity and schema/migration execution (`dotnet ef database update`) cannot be verified in this container.
3. **Docker / Docker Compose is not installed.**
   - *Impact:* Container orchestration (`docker compose up`) cannot be executed locally in this sandbox.
4. **Git repository is not initialized here** (`fatal: not a git repository`).
   - *Impact:* Local git branch/tag checkpoints cannot be committed automatically until linked to `https://github.com/BinBilal/eClinic-Erp`.

All backend `.NET 8` code, solution/project files, EF Core configurations, migration scripts, PostgreSQL schema scripts, Docker configuration, and automated test suites are authored completely so they can be restored, built, migrated, and tested immediately on a host with `.NET 8 SDK` and `PostgreSQL 16`.
