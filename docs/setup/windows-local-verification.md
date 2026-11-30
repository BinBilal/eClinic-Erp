# eClinic ERP — Local Windows Runtime Verification Guide (Day 2 Backend)

Use this step-by-step guide to verify restoration, compilation, all 16 PostgreSQL schemas/migrations, seeding, automated tests, all 16 services + API Gateway, and critical end-to-end security & business workflows on Windows 10/11 before starting Day 3.

---

## 1. Prerequisites (Windows)

1. **Install .NET 10 LTS SDK (`10.0.x`)**:
   ```powershell
   winget install Microsoft.DotNet.SDK.10
   dotnet --info
   ```
   Confirm `10.0.x` is installed (`backend/global.json` pins `10.0.100` with `rollForward: latestFeature`).

2. **Install EF Core Global CLI Tool (`10.0.15` matching project packages)**:
   ```powershell
   dotnet tool install --global dotnet-ef --version 10.0.15
   dotnet ef --version
   ```

3. **Start PostgreSQL 16 + Redis (Docker Desktop recommended, or local PostgreSQL 16)**:
   - **Option A — Docker Desktop (recommended; automatically runs `database/init/01-create-schemas.sql`)**:
     ```powershell
     docker compose -f infrastructure\docker\docker-compose.yml up -d
     docker ps
     ```
   - **Option B — Native Windows PostgreSQL 16**:
     Create database `eclinic_erp` and initialize all 16 schemas:
     ```powershell
     psql -U postgres -c "CREATE DATABASE eclinic_erp;"
     psql -U postgres -d eclinic_erp -f database\init\01-create-schemas.sql
     ```

---

## 2. Environment Variables & Local Secrets (PowerShell)

Run in the repository root (`eClinic-Erp`):

```powershell
$env:ASPNETCORE_ENVIRONMENT = "Development"
$env:ECLINIC_DEFAULT_DB     = "Host=localhost;Port=5432;Database=eclinic_erp;Username=postgres;Password=postgres"
$env:ECLINIC_IDENTITY_DB    = $env:ECLINIC_DEFAULT_DB
$env:ECLINIC_TENANT_DB      = $env:ECLINIC_DEFAULT_DB
$env:Jwt__SigningKey        = "eClinic-Dev-Only-SigningKey-Replace-In-Prod-Min32Chars!"
$env:InternalService__Key   = "eClinic-Dev-Internal-Service-Key-Change-In-Prod"
$env:ConnectionStrings__DefaultConnection = $env:ECLINIC_DEFAULT_DB
$env:ConnectionStrings__IdentityDb        = $env:ECLINIC_DEFAULT_DB
$env:ConnectionStrings__TenantDb          = $env:ECLINIC_DEFAULT_DB
```

---

## 3. Restore & Build All 90 Solution Projects (.NET 10 LTS)

```powershell
dotnet restore backend\eClinic.sln
dotnet build backend\eClinic.sln -c Release --no-restore
```

---

## 4. Generate & Apply All 16 EF Core Migrations

```powershell
$services = @(
  @{ Svc = "Identity";                 Ctx = "IdentityDbContext" },
  @{ Svc = "TenantManagement";         Ctx = "TenantDbContext" },
  @{ Svc = "PlatformAdministration";   Ctx = "PlatformAdministrationDbContext" },
  @{ Svc = "PharmacyManagement";       Ctx = "PharmacyManagementDbContext" },
  @{ Svc = "PharmaceuticalManagement"; Ctx = "PharmaceuticalManagementDbContext" },
  @{ Svc = "ProductManagement";        Ctx = "ProductManagementDbContext" },
  @{ Svc = "InventoryManagement";      Ctx = "InventoryManagementDbContext" },
  @{ Svc = "SalesManagement";          Ctx = "SalesManagementDbContext" },
  @{ Svc = "PurchasingManagement";     Ctx = "PurchasingManagementDbContext" },
  @{ Svc = "FinanceManagement";        Ctx = "FinanceManagementDbContext" },
  @{ Svc = "CustomerManagement";       Ctx = "CustomerManagementDbContext" },
  @{ Svc = "LaboratoryManagement";     Ctx = "LaboratoryManagementDbContext" },
  @{ Svc = "NotificationManagement";   Ctx = "NotificationManagementDbContext" },
  @{ Svc = "ReportingManagement";      Ctx = "ReportingManagementDbContext" },
  @{ Svc = "AuditLogging";             Ctx = "AuditLoggingDbContext" },
  @{ Svc = "FileManagement";           Ctx = "FileManagementDbContext" }
)

foreach ($item in $services) {
  $infra = "backend\src\Services\$($item.Svc)\$($item.Svc).Infrastructure\$($item.Svc).Infrastructure.csproj"
  $api   = "backend\src\Services\$($item.Svc)\$($item.Svc).Api\$($item.Svc).Api.csproj"
  Write-Host "Migrating $($item.Svc) ($($item.Ctx))..." -ForegroundColor Cyan
  dotnet ef migrations add InitialCreate --project $infra --startup-project $api --context $item.Ctx --output-dir Persistence\Migrations --configuration Release --no-build
  if ($LASTEXITCODE -ne 0) { throw "Migration add failed for $($item.Svc)" }
  dotnet ef database update --project $infra --startup-project $api --context $item.Ctx --configuration Release
  if ($LASTEXITCODE -ne 0) { throw "Database update failed for $($item.Svc)" }
}
```

---

## 5. Seed Development Tenants, Roles, Permissions & Accounts

Both seeders exit cleanly upon completion when `--seed` is supplied:

```powershell
dotnet run --project backend\src\Services\TenantManagement\TenantManagement.Api\TenantManagement.Api.csproj -- --seed
dotnet run --project backend\src\Services\Identity\Identity.Api\Identity.Api.csproj -- --seed
```

Seeded accounts:
- **Super Admin**: `superadmin@miahict.so` / `EClinic@Super2026!`
- **Pharmacy Admin** (`Al-Shifa Pharmacy`, `11111111-1111-1111-1111-111111111101`): `hassan@alshifapharma.so` / `Pharmacy@2026!`
- **Pharmaceutical Admin** (`Benaadir Pharmaceutical`, `22222222-2222-2222-2222-222222222201`): `ops@benaadirpharma.so` / `Pharma@2026!`

---

## 6. Run All 29 Automated Tests

```powershell
dotnet test backend\eClinic.sln -c Release --no-build --verbosity normal
```

---

## 7. Start API Gateway & All 16 Microservices

```powershell
$hosts = @(
  "backend\src\Services\Identity\Identity.Api\Identity.Api.csproj",
  "backend\src\Services\TenantManagement\TenantManagement.Api\TenantManagement.Api.csproj",
  "backend\src\Services\PlatformAdministration\PlatformAdministration.Api\PlatformAdministration.Api.csproj",
  "backend\src\Services\PharmacyManagement\PharmacyManagement.Api\PharmacyManagement.Api.csproj",
  "backend\src\Services\PharmaceuticalManagement\PharmaceuticalManagement.Api\PharmaceuticalManagement.Api.csproj",
  "backend\src\Services\ProductManagement\ProductManagement.Api\ProductManagement.Api.csproj",
  "backend\src\Services\InventoryManagement\InventoryManagement.Api\InventoryManagement.Api.csproj",
  "backend\src\Services\SalesManagement\SalesManagement.Api\SalesManagement.Api.csproj",
  "backend\src\Services\PurchasingManagement\PurchasingManagement.Api\PurchasingManagement.Api.csproj",
  "backend\src\Services\FinanceManagement\FinanceManagement.Api\FinanceManagement.Api.csproj",
  "backend\src\Services\CustomerManagement\CustomerManagement.Api\CustomerManagement.Api.csproj",
  "backend\src\Services\LaboratoryManagement\LaboratoryManagement.Api\LaboratoryManagement.Api.csproj",
  "backend\src\Services\NotificationManagement\NotificationManagement.Api\NotificationManagement.Api.csproj",
  "backend\src\Services\ReportingManagement\ReportingManagement.Api\ReportingManagement.Api.csproj",
  "backend\src\Services\AuditLogging\AuditLogging.Api\AuditLogging.Api.csproj",
  "backend\src\Services\FileManagement\FileManagement.Api\FileManagement.Api.csproj",
  "backend\src\Gateway\ApiGateway\ApiGateway.csproj"
)

$jobs = foreach ($proj in $hosts) {
  Start-Job -ScriptBlock {
    param($p, $wd)
    Set-Location $wd
    dotnet run --project $p --no-build -c Release
  } -ArgumentList $proj, (Get-Location).Path
}

Start-Sleep -Seconds 8
5000..5016 | ForEach-Object {
  $code = (Invoke-WebRequest -Uri "http://localhost:$_/health" -UseBasicParsing).StatusCode
  Write-Host "Port $_ /health -> $code"
}
```

To stop all background service jobs later:
```powershell
$jobs | Stop-Job; $jobs | Remove-Job
```

---

## 8. Verify Tenant Isolation & Critical End-to-End Workflows

```powershell
$gw = "http://localhost:5000"

# 1. Authenticate as Super Admin, Pharmacy Admin, and Pharmaceutical Admin
$superToken = (Invoke-RestMethod -Method Post "$gw/api/identity/auth/login" -ContentType "application/json" -Body '{"email":"superadmin@miahict.so","password":"EClinic@Super2026!"}').data.accessToken
$phmToken   = (Invoke-RestMethod -Method Post "$gw/api/identity/auth/login" -ContentType "application/json" -Body '{"email":"hassan@alshifapharma.so","password":"Pharmacy@2026!"}').data.accessToken
$phlToken   = (Invoke-RestMethod -Method Post "$gw/api/identity/auth/login" -ContentType "application/json" -Body '{"email":"ops@benaadirpharma.so","password":"Pharma@2026!"}').data.accessToken

# 2. Verify Super Admin CANNOT read private Pharmacy/Sales/Inventory/Lab endpoints (expect 403)
try { Invoke-RestMethod "$gw/api/sales" -Headers @{ Authorization = "Bearer $superToken" } } catch { Write-Host "SuperAdmin /api/sales -> $($_.Exception.Response.StatusCode.value__)" }

# 3. Verify Pharmaceutical CANNOT access Pharmacy Laboratory (expect 403)
try { Invoke-RestMethod "$gw/api/laboratory/tests" -Headers @{ Authorization = "Bearer $phlToken" } } catch { Write-Host "Pharma /api/laboratory -> $($_.Exception.Response.StatusCode.value__)" }

# 4. Verify Spoofed X-Tenant-Id header is rejected with 403
try { Invoke-RestMethod "$gw/api/products" -Headers @{ Authorization = "Bearer $phmToken"; "X-Tenant-Id" = "22222222-2222-2222-2222-222222222201" } } catch { Write-Host "Spoofed X-Tenant-Id -> $($_.Exception.Response.StatusCode.value__)" }

# 5. Pharmacy Workflow: Product -> Batch -> Customer -> Sale -> Finance Overview -> Audit -> Reports
$prod = (Invoke-RestMethod -Method Post "$gw/api/products" -Headers @{ Authorization = "Bearer $phmToken" } -ContentType "application/json" -Body '{"sku":"AMX-500","name":"Amoxicillin 500mg","genericName":"Amoxicillin","category":"Antibiotics","manufacturer":"Benaadir","dosageForm":"Capsule","unit":"Box","costPrice":4.50,"sellPrice":7.00,"minimumStock":10,"requiresPrescription":false}').data
$null = Invoke-RestMethod -Method Post "$gw/api/inventory/batches" -Headers @{ Authorization = "Bearer $phmToken" } -ContentType "application/json" -Body "{`"productId`":`"$($prod.id)`",`"productName`":`"Amoxicillin 500mg`",`"batchNumber`":`"B-2026-01`",`"expiryDate`":`"2027-12-31`",`"quantity`":50,`"minimumStockLevel`":10,`"unitCost`":4.50,`"warehouseLocation`":`"Shelf A1`"}"
$cust = (Invoke-RestMethod -Method Post "$gw/api/customers" -Headers @{ Authorization = "Bearer $phmToken" } -ContentType "application/json" -Body '{"fullName":"Hodan Clinic","customerType":"Clinic","phone":"+252615111222","email":"hodan@clinic.so","address":"Hodan, Mogadishu"}').data
$sale = (Invoke-RestMethod -Method Post "$gw/api/sales" -Headers @{ Authorization = "Bearer $phmToken" } -ContentType "application/json" -Body "{`"customerId`":`"$($cust.id)`",`"customerName`":`"Hodan Clinic`",`"paymentMethod`":`"Cash`",`"amountPaid`":14.00,`"invoiceDiscount`":0,`"items`":[{`"productId`":`"$($prod.id)`",`"productName`":`"Amoxicillin 500mg`",`"quantity`":2,`"unitPrice`":7.00,`"discount`":0}]}").data
Invoke-RestMethod "$gw/api/finance/overview?period=monthly" -Headers @{ Authorization = "Bearer $phmToken" }
Invoke-RestMethod "$gw/api/reports/summary?period=monthly" -Headers @{ Authorization = "Bearer $phmToken" }
Invoke-RestMethod "$gw/api/audit/recent" -Headers @{ Authorization = "Bearer $phmToken" }

# 6. Confirm Pharmaceutical Tenant sees ZERO of Pharmacy's products/sales/finance (strict tenant isolation)
Invoke-RestMethod "$gw/api/products" -Headers @{ Authorization = "Bearer $phlToken" }
Invoke-RestMethod "$gw/api/sales" -Headers @{ Authorization = "Bearer $phlToken" }
```
