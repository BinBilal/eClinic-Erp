#!/usr/bin/env bash
set -euo pipefail

# Run EF Core Initial Migration generation and PostgreSQL database update across all 16 services
# Requires .NET 10 SDK, dotnet-ef tool, and PostgreSQL running on localhost:5432 (or via Docker Compose).

SERVICES=(
  "Identity:IdentityDbContext"
  "TenantManagement:TenantDbContext"
  "PlatformAdministration:PlatformAdministrationDbContext"
  "PharmacyManagement:PharmacyManagementDbContext"
  "PharmaceuticalManagement:PharmaceuticalManagementDbContext"
  "ProductManagement:ProductManagementDbContext"
  "InventoryManagement:InventoryManagementDbContext"
  "SalesManagement:SalesManagementDbContext"
  "PurchasingManagement:PurchasingManagementDbContext"
  "FinanceManagement:FinanceManagementDbContext"
  "CustomerManagement:CustomerManagementDbContext"
  "LaboratoryManagement:LaboratoryManagementDbContext"
  "NotificationManagement:NotificationManagementDbContext"
  "ReportingManagement:ReportingManagementDbContext"
  "AuditLogging:AuditLoggingDbContext"
  "FileManagement:FileManagementDbContext"
)

for entry in "${SERVICES[@]}"; do
  SVC="${entry%%:*}"
  CTX="${entry##*:}"
  INFRA="backend/src/Services/${SVC}/${SVC}.Infrastructure/${SVC}.Infrastructure.csproj"
  API="backend/src/Services/${SVC}/${SVC}.Api/${SVC}.Api.csproj"

  echo "==> Generating InitialCreate migration for ${SVC} (${CTX})"
  dotnet ef migrations add InitialCreate --context "${CTX}" --project "${INFRA}" --startup-project "${API}" --output-dir Persistence/Migrations || true

  echo "==> Applying database migration for ${SVC}"
  dotnet ef database update --context "${CTX}" --project "${INFRA}" --startup-project "${API}"
done
