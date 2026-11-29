-- =============================================================================
-- eClinic ERP — Safe Demo Data Cleanup Script (PostgreSQL / Npgsql PascalCase)
-- =============================================================================
-- Purpose:
--   Removes ALL seeded demo accounts, demo tenants, and synthetic demo records
--   across all 16 microservice schemas while strictly preserving:
--     - Database schemas and DDL structure
--     - "__EFMigrationsHistory" tables in every schema
--     - identity.permissions
--     - identity.roles (where "IsSystemRole" = TRUE) & identity.role_permissions
--     - platform_admin.platform_settings
--
-- Usage:
--   Always run scripts/backup-and-cleanup-demo.sh first so a verified pg_dump
--   backup exists before executing this script.
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f database/cleanup/01-cleanup-demo-data.sql
-- =============================================================================

BEGIN;

-- Canonical demo identifiers known from earlier dev seeding & UI demo datasets
CREATE TEMP TABLE _demo_tenant_ids (id uuid PRIMARY KEY) ON COMMIT DROP;
INSERT INTO _demo_tenant_ids (id)
VALUES
    ('11111111-1111-1111-1111-111111111101'::uuid),
    ('22222222-2222-2222-2222-222222222201'::uuid);

-- Include any existing tenant rows matching demo codes, slugs, or emails
INSERT INTO _demo_tenant_ids (id)
SELECT "Id"
FROM tenant_management.tenants
WHERE lower("ContactEmail") IN (
        'hassan@alshifapharma.so',
        'ops@benaadirpharma.so',
        'msaeed@garowecentral.so'
      )
   OR lower("Slug") IN ('al-shifa-pharmacy', 'benaadir-pharmaceutical', 'garowe-central-pharmacy')
   OR "Code" IN ('PHM-2026-001', 'PHL-2026-001')
ON CONFLICT (id) DO NOTHING;

CREATE TEMP TABLE _demo_user_ids (id uuid PRIMARY KEY) ON COMMIT DROP;
INSERT INTO _demo_user_ids (id)
VALUES
    ('00000000-0000-0000-0000-000000000001'::uuid),
    ('11111111-1111-1111-1111-111111111111'::uuid),
    ('22222222-2222-2222-2222-222222222222'::uuid);

INSERT INTO _demo_user_ids (id)
SELECT "Id"
FROM identity.users
WHERE lower("Email") IN (
        'superadmin@miahict.so',
        'hassan@alshifapharma.so',
        'ops@benaadirpharma.so',
        'msaeed@garowecentral.so'
      )
   OR "TenantId" IN (SELECT id FROM _demo_tenant_ids)
ON CONFLICT (id) DO NOTHING;

-- -----------------------------------------------------------------------------
-- 1. Operational Tenant Schemas (Child tables before parent tables)
-- -----------------------------------------------------------------------------

-- Laboratory (lab_test_requests -> lab_patients)
DELETE FROM laboratory.lab_test_requests
WHERE "TenantId" IN (SELECT id FROM _demo_tenant_ids);

DELETE FROM laboratory.lab_patients
WHERE "TenantId" IN (SELECT id FROM _demo_tenant_ids);

-- Sales (sale_line_items -> sale_invoices)
DELETE FROM sales.sale_line_items
WHERE "SaleInvoiceId" IN (
    SELECT "Id" FROM sales.sale_invoices WHERE "TenantId" IN (SELECT id FROM _demo_tenant_ids)
);

DELETE FROM sales.sale_invoices
WHERE "TenantId" IN (SELECT id FROM _demo_tenant_ids);

-- Purchasing (purchase_order_items -> purchase_orders -> suppliers)
DELETE FROM purchasing.purchase_order_items
WHERE "PurchaseOrderId" IN (
    SELECT "Id" FROM purchasing.purchase_orders WHERE "TenantId" IN (SELECT id FROM _demo_tenant_ids)
);

DELETE FROM purchasing.purchase_orders
WHERE "TenantId" IN (SELECT id FROM _demo_tenant_ids);

DELETE FROM purchasing.suppliers
WHERE "TenantId" IN (SELECT id FROM _demo_tenant_ids);

-- Inventory (stock_movements -> inventory_batches)
DELETE FROM inventory.stock_movements
WHERE "TenantId" IN (SELECT id FROM _demo_tenant_ids);

DELETE FROM inventory.inventory_batches
WHERE "TenantId" IN (SELECT id FROM _demo_tenant_ids);

-- Products (products -> product_categories)
DELETE FROM product.products
WHERE "TenantId" IN (SELECT id FROM _demo_tenant_ids);

DELETE FROM product.product_categories
WHERE "TenantId" IN (SELECT id FROM _demo_tenant_ids);

-- Customers (customer_balance_transactions -> customers)
DELETE FROM customer.customer_balance_transactions
WHERE "TenantId" IN (SELECT id FROM _demo_tenant_ids)
   OR "CustomerId" IN (
       SELECT "Id" FROM customer.customers WHERE "TenantId" IN (SELECT id FROM _demo_tenant_ids)
   );

DELETE FROM customer.customers
WHERE "TenantId" IN (SELECT id FROM _demo_tenant_ids);

-- Finance
DELETE FROM finance.financial_ledger_entries
WHERE "TenantId" IN (SELECT id FROM _demo_tenant_ids);

DELETE FROM finance.expense_records
WHERE "TenantId" IN (SELECT id FROM _demo_tenant_ids);

-- Pharmacy & Pharmaceutical profiles/sub-units
DELETE FROM pharmacy.pharmacy_branches
WHERE "TenantId" IN (SELECT id FROM _demo_tenant_ids);

DELETE FROM pharmacy.pharmacy_profiles
WHERE "TenantId" IN (SELECT id FROM _demo_tenant_ids);

DELETE FROM pharmaceutical.warehouse_zones
WHERE "TenantId" IN (SELECT id FROM _demo_tenant_ids);

DELETE FROM pharmaceutical.pharmaceutical_profiles
WHERE "TenantId" IN (SELECT id FROM _demo_tenant_ids);

-- -----------------------------------------------------------------------------
-- 2. Shared/Dual-Scope Operational Schemas (Demo records only)
-- -----------------------------------------------------------------------------
DELETE FROM notification.in_app_notifications
WHERE "TenantId" IN (SELECT id FROM _demo_tenant_ids)
   OR "Title" ILIKE '%Al-Shifa%'
   OR "Title" ILIKE '%Benaadir%'
   OR "Message" ILIKE '%Al-Shifa%'
   OR "Message" ILIKE '%Benaadir%'
   OR "Message" ILIKE '%Garowe Central%';

DELETE FROM reporting.report_execution_logs
WHERE "TenantId" IN (SELECT id FROM _demo_tenant_ids)
   OR "RequestedByUserId" IN (SELECT id FROM _demo_user_ids);

DELETE FROM file_management.stored_files
WHERE "TenantId" IN (SELECT id FROM _demo_tenant_ids)
   OR "UploadedByUserId" IN (SELECT id FROM _demo_user_ids);

DELETE FROM audit.audit_trail_entries
WHERE "TenantId" IN (SELECT id FROM _demo_tenant_ids)
   OR "ActorUserId" IN (SELECT id FROM _demo_user_ids)
   OR lower("ActorEmail") IN (
       'superadmin@miahict.so',
       'hassan@alshifapharma.so',
       'ops@benaadirpharma.so',
       'msaeed@garowecentral.so'
   );

-- -----------------------------------------------------------------------------
-- 3. Platform Administration Demo Applications & Dispatch Logs
--    (platform_settings is explicitly preserved)
-- -----------------------------------------------------------------------------
DELETE FROM platform_admin.credential_dispatch_logs
WHERE "TenantId" IN (SELECT id FROM _demo_tenant_ids)
   OR "UserId" IN (SELECT id FROM _demo_user_ids)
   OR lower("RecipientEmail") IN (
       'hassan@alshifapharma.so',
       'ops@benaadirpharma.so',
       'msaeed@garowecentral.so'
   );

DELETE FROM platform_admin.business_applications
WHERE "ProvisionedTenantId" IN (SELECT id FROM _demo_tenant_ids)
   OR lower("Email") IN (
       'hassan@alshifapharma.so',
       'ops@benaadirpharma.so',
       'msaeed@garowecentral.so'
   )
   OR "ReferenceNumber" IN ('APP-2026-1051', 'APP-PHM-2026-0001', 'APP-PHL-2026-0002');

-- -----------------------------------------------------------------------------
-- 4. Tenant Management Demo Tenants, Configurations & Memberships
-- -----------------------------------------------------------------------------
DELETE FROM tenant_management.tenant_memberships
WHERE "TenantId" IN (SELECT id FROM _demo_tenant_ids)
   OR "UserId" IN (SELECT id FROM _demo_user_ids);

DELETE FROM tenant_management.tenant_configurations
WHERE "TenantId" IN (SELECT id FROM _demo_tenant_ids);

DELETE FROM tenant_management.tenants
WHERE "Id" IN (SELECT id FROM _demo_tenant_ids);

-- -----------------------------------------------------------------------------
-- 5. Identity Demo Users, Tokens, Sessions, Login History & Security Events
--    (identity.permissions, identity.roles, identity.role_permissions preserved)
-- -----------------------------------------------------------------------------
DELETE FROM identity.refresh_tokens
WHERE "UserId" IN (SELECT id FROM _demo_user_ids);

DELETE FROM identity.user_sessions
WHERE "UserId" IN (SELECT id FROM _demo_user_ids)
   OR "TenantId" IN (SELECT id FROM _demo_tenant_ids);

DELETE FROM identity.login_histories
WHERE "UserId" IN (SELECT id FROM _demo_user_ids)
   OR "TenantId" IN (SELECT id FROM _demo_tenant_ids)
   OR lower("AttemptedEmail") IN (
       'superadmin@miahict.so',
       'hassan@alshifapharma.so',
       'ops@benaadirpharma.so',
       'msaeed@garowecentral.so'
   );

DELETE FROM identity.security_events
WHERE "UserId" IN (SELECT id FROM _demo_user_ids)
   OR "TenantId" IN (SELECT id FROM _demo_tenant_ids);

-- ASP.NET Core Identity link tables (when present)
DO $$
BEGIN
    IF to_regclass('identity."AspNetUserRoles"') IS NOT NULL THEN
        EXECUTE 'DELETE FROM identity."AspNetUserRoles" WHERE "UserId" IN (SELECT id FROM _demo_user_ids)';
    END IF;
    IF to_regclass('identity."AspNetUserClaims"') IS NOT NULL THEN
        EXECUTE 'DELETE FROM identity."AspNetUserClaims" WHERE "UserId" IN (SELECT id FROM _demo_user_ids)';
    END IF;
    IF to_regclass('identity."AspNetUserLogins"') IS NOT NULL THEN
        EXECUTE 'DELETE FROM identity."AspNetUserLogins" WHERE "UserId" IN (SELECT id FROM _demo_user_ids)';
    END IF;
    IF to_regclass('identity."AspNetUserTokens"') IS NOT NULL THEN
        EXECUTE 'DELETE FROM identity."AspNetUserTokens" WHERE "UserId" IN (SELECT id FROM _demo_user_ids)';
    END IF;
END $$;

DELETE FROM identity.users
WHERE "Id" IN (SELECT id FROM _demo_user_ids);

-- Remove only non-system tenant-created custom roles belonging to demo tenants
DELETE FROM identity.roles
WHERE "IsSystemRole" = FALSE
  AND "TenantId" IN (SELECT id FROM _demo_tenant_ids);

-- -----------------------------------------------------------------------------
-- 6. Post-Cleanup Integrity Verification
-- -----------------------------------------------------------------------------
SELECT
    (SELECT count(*) FROM identity.permissions) AS preserved_permissions_count,
    (SELECT count(*) FROM identity.roles WHERE "IsSystemRole" = TRUE) AS preserved_system_roles_count,
    (SELECT count(*) FROM identity.role_permissions) AS preserved_role_permissions_count,
    (SELECT count(*) FROM identity.users WHERE lower("Email") IN ('superadmin@miahict.so', 'hassan@alshifapharma.so', 'ops@benaadirpharma.so', 'msaeed@garowecentral.so')) AS remaining_demo_users,
    (SELECT count(*) FROM tenant_management.tenants WHERE lower("Slug") IN ('al-shifa-pharmacy', 'benaadir-pharmaceutical', 'garowe-central-pharmacy')) AS remaining_demo_tenants;

COMMIT;
