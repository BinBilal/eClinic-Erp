# eClinic ERP — Identity, Authentication & Multi-Tenant Isolation

## 1. Security Model & Fail-Closed Principles

1. **Identity Authority (`identity` schema)**:
   - Owns `ApplicationUser`, `ApplicationRole`, `Permission`, `RolePermission`, `RefreshToken`, `UserSession`, `LoginHistory`, and `SecurityEvent`.
   - Uses ASP.NET Core Identity for password hashing (`PBKDF2`), unique normalized emails, password complexity, and account lockout (5 attempts / 15 min).
   - Refresh tokens are 64-byte CSPRNG secrets stored strictly as SHA-256 hashes (`TokenHasher`), rotated on every refresh, validated against active `UserSession` state, and trigger full user token-family revocation upon replay detection.

2. **Server-Authoritative Tenant Context (`ServiceDefaults`)**:
   - `HttpTenantContext` derives `TenantId`, `TenantType`, `HasTenant`, and `IsSuperAdmin` exclusively from server-verified JWT claims (`tenant_id`, `tenant_type`, `Role`).
   - `TenantValidationMiddleware` rejects any authenticated request carrying a conflicting or unauthorized `X-Tenant-Id` header with `403 Forbidden`, and rejects non-SuperAdmin requests lacking a valid `tenant_id` claim.
   - `PermissionAuthorizationHandler` strictly evaluates granted `permission` claims with **zero** wildcard bypass for any role. `Permissions.SuperAdminPermissions` excludes all private Pharmacy/Pharmaceutical operational permissions.

3. **Fail-Closed EF Core Isolation**:
   - All 9 private operational service `DbContext`s (`PharmacyManagement`, `PharmaceuticalManagement`, `ProductManagement`, `InventoryManagement`, `SalesManagement`, `PurchasingManagement`, `FinanceManagement`, `CustomerManagement`, `LaboratoryManagement`) enforce:
     `!e.IsDeleted && _tenantContext != null && !_tenantContext.IsSuperAdmin && _tenantContext.TenantId.HasValue && e.TenantId == _tenantContext.TenantId.Value`
     plus `[RequireTenantScope]` at the API controller layer. Missing context returns 0 rows; Super Admin receives 0 private operational rows and `403 Forbidden` on operational APIs.
   - Dual-scope services (`AuditLogging`, `NotificationManagement`, `ReportingManagement`, `FileManagement`) isolate `TenantId == null` (Platform Super Admin only) from `TenantId == tenantId` (matching tenant only), and return 0 rows when context is null.
   - `IdentityDbContext` applies tenant-scoped query filters for authenticated non-SuperAdmin callers, while `UserService`, `RoleService`, and `PasswordService` enforce matching `TenantId` and privilege-escalation checks in the service layer.
