# eClinic ERP — Backend Service Catalog, Boundaries & Database Ownership

**Architecture Style:** Modular Microservices with Clean / Onion Layering per Service  
**Database Strategy:** Single PostgreSQL 16 Server Instance (`eclinic_erp`) with **16 strictly isolated private schemas** (`HasDefaultSchema` per `DbContext`, zero cross-schema foreign keys or direct table reads).  
**Gateway:** YARP Reverse Proxy (`ApiGateway`) forwarding authenticated requests to downstream services.

---

## 1. Shared Building Blocks (`backend/src/BuildingBlocks/`)

| Project | Responsibility |
|---|---|
| `SharedKernel` | Base `Entity`, `AggregateRoot`, `TenantEntity` (`ITenantOwned`), `ISoftDeletable`, `DomainEvent`, `Result`/`Error`, `ITenantContext`, `ICurrentUser`, `IDateTimeProvider`. |
| `SharedContracts` | Canonical `Permissions`, `ApiResponse<T>`, `PagedResponse<T>`, `TenantType`, `TenantStatus`, cross-service integration events. |
| `Common` | Guard clauses (`Guard`), pagination helpers, URL/slug generator. |
| `Observability` | Serilog structured logging, `CorrelationIdMiddleware`, redaction policy preventing credential/token logging. |
| `ServiceDefaults` | Shared JWT Bearer configuration, dynamic `PermissionPolicyProvider` + `PermissionAuthorizationHandler`, `HttpTenantContext`, `TenantValidationMiddleware`, RFC 7807 `GlobalExceptionHandler`, Swagger JWT setup, `/health` endpoints. |

---

## 2. Complete 16-Service Catalog & Schema Ownership

| # | Service | PostgreSQL Schema | Business & Data Ownership | Authorized Roles / Notes |
|---|---|---|---|---|
| 1 | **Identity** | `identity` | Users, password hashes, roles, permissions, role-permission mappings, refresh token hashes, user sessions, login history, security events. | Public (`/auth/login`, `/auth/refresh`), Authenticated (`/auth/me`, `/password`), Super Admin / Tenant Admin (user/role management scoped to tenant). |
| 2 | **TenantManagement** | `tenant_management` | Tenants, business type (`Pharmacy` / `Pharmaceutical`), status (`Pending` / `Active` / `Suspended` / `Deactivated`), tenant memberships, tenant configuration. | Super Admin (lifecycle & provisioning), Internal/Gateway validation, Tenant Admin (own tenant profile). |
| 3 | **PlatformAdministration** | `platform_admin` | Public business applications, review decisions, approval/rejection workflow, platform-wide settings, WhatsApp provisioning dispatch records. | Public (`POST /applications`, `GET /applications/status/{ref}`), Super Admin (review, approve, reject, config). |
| 4 | **PharmacyManagement** | `pharmacy` | Pharmacy operational profiles, branch metadata, dispensary/lab toggles, pharmacy operational settings. | Pharmacy Admin only (`TenantType == Pharmacy`, isolated by `TenantId`; Super Admin blocked). |
| 5 | **PharmaceuticalManagement** | `pharmaceutical` | Pharmaceutical supply profiles, warehouse zones, cold-chain settings, credit policy defaults. | Pharmaceutical Admin only (`TenantType == Pharmaceutical`, isolated by `TenantId`; Super Admin blocked). |
| 6 | **ProductManagement** | `product` | Tenant-scoped medicine/product catalog, SKU, generic name, category, manufacturer, unit, pricing, minimum stock threshold. | Pharmacy Admin / Pharmaceutical Admin (strictly isolated by `TenantId`). |
| 7 | **InventoryManagement** | `inventory` | Stock balances, stock movements (`Purchase`, `Sale`, `Adjustment`, `Return`), batch records, expiry dates, FEFO tracking, reorder alerts. | Pharmacy Admin / Pharmaceutical Admin (strictly isolated by `TenantId`). |
| 8 | **SalesManagement** | `sales` | POS transactions, invoices, sale line items, discounts, payment method (`Cash`, `EVC Plus`, `Zaad`, `Bank Transfer`, `Credit`), payment status. | Pharmacy Admin / Pharmaceutical Admin (strictly isolated by `TenantId`). |
| 9 | **PurchasingManagement** | `purchasing` | **Authoritative owner of Suppliers** (single ownership — not duplicated in `CustomerManagement`), purchase orders, PO items, goods receiving, supplier payables. | Pharmacy Admin / Pharmaceutical Admin (strictly isolated by `TenantId`). |
| 10 | **FinanceManagement** | `finance` | Income ledger, operating expenses, customer/supplier payments, receivables, payables, net profit calculations. | Pharmacy Admin / Pharmaceutical Admin (strictly isolated by `TenantId`). |
| 11 | **CustomerManagement** | `customer` | Customer profiles (`Individual`, `Clinic`, `Pharmacy`, `Hospital`), contact info, customer receivable balances, purchase summary. | Pharmacy Admin / Pharmaceutical Admin (strictly isolated by `TenantId`). |
| 12 | **LaboratoryManagement** | `laboratory` | Pharmacy clinical laboratory patients, test requests, diagnostic values, clinical notes, PDF reports archived via `FileManagement`, WhatsApp share log. | Pharmacy Admin only (`TenantType == Pharmacy`, isolated by `TenantId`). |
| 13 | **NotificationManagement** | `notification` | In-app notifications, read/unread state, low-stock and near-expiry alert preferences. | Dual-scope: Platform (`TenantId == null`) or owning `TenantId`. |
| 14 | **ReportingManagement** | `reporting` | Report definitions, execution metadata, cross-service aggregation, dashboard financial/inventory/platform reports. | Dual-scope: Platform (`TenantId == null`) or owning `TenantId`. |
| 15 | **AuditLogging** | `audit` | Append-only audit events (`ActorId`, `TenantId`, `Scope`, `Module`, `Action`, `Resource`, `Timestamp`). Redacts credentials/tokens. | Dual-scope: Super Admin (`TenantId == null`) or Tenant Admin (`TenantId`). |
| 16 | **FileManagement** | `file_management` | File metadata, document category (`lab_reports`, `licenses`, `general`), SHA-256 digest, confined storage keys, authorized download/delete. | Dual-scope: Super Admin (`TenantId == null`) or owning `TenantId`. |

---

## 3. Dependency Rules

1. **Layered Dependency Direction inside every service:**
   - `Domain` → `SharedKernel` (never references `Application`, `Infrastructure`, or `Api`).
   - `Contracts` → `SharedContracts`.
   - `Application` → `Domain`, `Contracts`, `SharedKernel`, `SharedContracts`, `Common`.
   - `Infrastructure` → `Application`, `Domain`, `SharedKernel`, `ServiceDefaults`, `Observability`.
   - `Api` → `Application`, `Infrastructure`, `Contracts`, `ServiceDefaults`, `Observability`.
2. **Inter-Service Boundary Rule:**
   - Services **never** reference another service's `.Domain` or `.Infrastructure` assemblies or query another service's PostgreSQL schema.
   - Cross-service communication occurs strictly via `.Contracts` HTTP clients or domain integration events.
3. **API Gateway Rule:**
   - YARP routes traffic and validates JWT tokens at the edge, while every downstream service independently validates JWT signatures, permissions, and `TenantId`.

---

## 4. Day 2 Service-to-Service Integrations

| Flow | Services Involved | Transport & Security |
|---|---|---|
| Tenant Application Approval | `PlatformAdministration` → `TenantManagement` (`/api/tenants/internal/provision`, `/api/tenants/internal/{id}/memberships`) → `Identity` (`/api/identity/internal/provision-admin`) → `AuditLogging` & `NotificationManagement` | `HttpClient` (15s timeout) via `ServiceForwardingHandler` + `X-Internal-Service-Key` |
| POS Sale Completion & Payment Sync | `SalesManagement` → `InventoryManagement` (`/api/inventory/internal/deduct`) → `FinanceManagement` (`/api/finance/internal/record-sale`, `/api/finance/internal/record-payment`) → `CustomerManagement` (`/api/customers/{id}/internal-sale`, `/api/customers/{id}/internal-payment`) → `AuditLogging` | Forwarded Bearer JWT + `X-Internal-Service-Key` + `X-Correlation-Id` |
| Purchase Order Receiving | `PurchasingManagement` → `InventoryManagement` (`/api/inventory/internal/receive`) → `FinanceManagement` (`/api/finance/internal/record-purchase`) → `AuditLogging` | Forwarded Bearer JWT + `X-Internal-Service-Key` |
| Clinical Lab Report PDF & WhatsApp Share | `LaboratoryManagement` → `FileManagement` (`/api/files/upload`, category `lab_reports`) → WhatsApp delivery tracking → `AuditLogging` | Forwarded Bearer JWT + `X-Internal-Service-Key` |
| Cross-Service Analytics | `ReportingManagement` → `SalesManagement`, `InventoryManagement`, `FinanceManagement`, `LaboratoryManagement`, `PlatformAdministration` | Forwarded Bearer JWT + `X-Internal-Service-Key` (15s timeout) |
| Operational Alerts & Audit Trail | Operational services → `AuditLogging` (`/api/audit/internal`) and `NotificationManagement` (`/api/notifications/internal`) | `IAuditEventClient` & `IInAppNotificationClient` (15s timeout, `X-Internal-Service-Key`) |

---

## 5. Verification & EF Core Migration Commands (Host with .NET 8 SDK & PostgreSQL 16)

```bash
# 1. Start PostgreSQL 16 + Redis (initializes all 16 schemas via database/init/01-create-schemas.sql)
docker compose -f infrastructure/docker/docker-compose.yml up -d

# 2. Restore, build, and run automated Unit, Architecture, Integration, and Functional test suites
dotnet restore backend/eClinic.sln
dotnet build backend/eClinic.sln -c Release --no-restore
dotnet test backend/eClinic.sln -c Release --no-build

# 3. Generate & apply EF Core InitialCreate migrations for all 16 DbContexts
# (Repeat per service or loop across all 16 Api/Infrastructure pairs)
dotnet tool install --global dotnet-ef --version 8.0.11
for pair in \
  "Identity:IdentityDbContext" \
  "TenantManagement:TenantDbContext" \
  "PlatformAdministration:PlatformAdministrationDbContext" \
  "PharmacyManagement:PharmacyManagementDbContext" \
  "PharmaceuticalManagement:PharmaceuticalManagementDbContext" \
  "ProductManagement:ProductManagementDbContext" \
  "InventoryManagement:InventoryManagementDbContext" \
  "SalesManagement:SalesManagementDbContext" \
  "PurchasingManagement:PurchasingManagementDbContext" \
  "FinanceManagement:FinanceManagementDbContext" \
  "CustomerManagement:CustomerManagementDbContext" \
  "LaboratoryManagement:LaboratoryManagementDbContext" \
  "NotificationManagement:NotificationManagementDbContext" \
  "ReportingManagement:ReportingManagementDbContext" \
  "AuditLogging:AuditLoggingDbContext" \
  "FileManagement:FileManagementDbContext"; do
  svc="${pair%%:*}"
  ctx="${pair##*:}"
  infra="backend/src/Services/$svc/$svc.Infrastructure/$svc.Infrastructure.csproj"
  api="backend/src/Services/$svc/$svc.Api/$svc.Api.csproj"
  dotnet ef migrations add InitialCreate --project "$infra" --startup-project "$api" --context "$ctx" --output-dir Persistence/Migrations
  dotnet ef database update --project "$infra" --startup-project "$api" --context "$ctx"
done

# 4. Seed Development Identity roles/users and matching Tenants
dotnet run --project backend/src/Services/TenantManagement/TenantManagement.Api/TenantManagement.Api.csproj -- --seed
dotnet run --project backend/src/Services/Identity/Identity.Api/Identity.Api.csproj -- --seed
```

