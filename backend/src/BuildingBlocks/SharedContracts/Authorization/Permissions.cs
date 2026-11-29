namespace eClinic.SharedContracts.Authorization;

public static class RoleNames
{
    public const string SuperAdmin = "SuperAdmin";
    public const string PharmacyAdmin = "PharmacyAdmin";
    public const string PharmaceuticalAdmin = "PharmaceuticalAdmin";
}

public static class Permissions
{
    public const string ClaimType = "permission";

    // Platform & Identity Administration
    public const string PlatformDashboardRead = "platform.dashboard.read";
    public const string PlatformConfigManage = "platform.config.manage";
    public const string ApplicationsReview = "applications.review";
    public const string TenantsRead = "tenants.read";
    public const string TenantsManage = "tenants.manage";

    public const string UsersRead = "users.read";
    public const string UsersManage = "users.manage";
    public const string RolesRead = "roles.read";
    public const string RolesManage = "roles.manage";
    public const string SessionsManage = "sessions.manage";
    public const string SecurityRead = "security.read";

    // Tenant Operational Permissions (Pharmacy & Pharmaceutical only — never granted to SuperAdmin)
    public const string ProductsRead = "products.read";
    public const string ProductsManage = "products.manage";
    public const string InventoryRead = "inventory.read";
    public const string InventoryManage = "inventory.manage";
    public const string SalesRead = "sales.read";
    public const string SalesCreate = "sales.create";
    public const string SalesManage = "sales.manage";
    public const string PurchasingRead = "purchasing.read";
    public const string PurchasingManage = "purchasing.manage";
    public const string CustomersRead = "customers.read";
    public const string CustomersManage = "customers.manage";
    public const string FinanceRead = "finance.read";
    public const string FinanceManage = "finance.manage";
    public const string LaboratoryRead = "laboratory.read";
    public const string LaboratoryManage = "laboratory.manage";

    // Cross-scope Supporting Permissions
    public const string NotificationsRead = "notifications.read";
    public const string NotificationsManage = "notifications.manage";
    public const string ReportsRead = "reports.read";
    public const string AuditRead = "audit.read";
    public const string FilesRead = "files.read";
    public const string FilesManage = "files.manage";

    public static readonly IReadOnlyList<string> All =
    [
        PlatformDashboardRead, PlatformConfigManage, ApplicationsReview, TenantsRead, TenantsManage,
        UsersRead, UsersManage, RolesRead, RolesManage, SessionsManage, SecurityRead,
        ProductsRead, ProductsManage, InventoryRead, InventoryManage, SalesRead, SalesCreate, SalesManage,
        PurchasingRead, PurchasingManage, CustomersRead, CustomersManage, FinanceRead, FinanceManage,
        LaboratoryRead, LaboratoryManage, NotificationsRead, NotificationsManage, ReportsRead,
        AuditRead, FilesRead, FilesManage
    ];

    /// <summary>
    /// Super Admin holds platform governance, account, audit, notification, report, and platform file permissions.
    /// Private tenant operational permissions (Products, Inventory, Sales, Purchasing, Customers, Finance, Laboratory)
    /// are explicitly excluded.
    /// </summary>
    public static readonly IReadOnlyList<string> SuperAdminPermissions =
    [
        PlatformDashboardRead, PlatformConfigManage, ApplicationsReview, TenantsRead, TenantsManage,
        UsersRead, UsersManage, RolesRead, RolesManage, SessionsManage, SecurityRead,
        NotificationsRead, NotificationsManage, ReportsRead, AuditRead, FilesRead, FilesManage
    ];

    public static readonly IReadOnlyList<string> PharmacyAdminPermissions =
    [
        UsersRead, UsersManage, ProductsRead, ProductsManage, InventoryRead, InventoryManage,
        SalesRead, SalesCreate, SalesManage, PurchasingRead, PurchasingManage, CustomersRead, CustomersManage,
        FinanceRead, FinanceManage, LaboratoryRead, LaboratoryManage, NotificationsRead, NotificationsManage,
        ReportsRead, AuditRead, FilesRead, FilesManage
    ];

    public static readonly IReadOnlyList<string> PharmaceuticalAdminPermissions =
    [
        UsersRead, UsersManage, ProductsRead, ProductsManage, InventoryRead, InventoryManage,
        SalesRead, SalesCreate, SalesManage, PurchasingRead, PurchasingManage, CustomersRead, CustomersManage,
        FinanceRead, FinanceManage, NotificationsRead, NotificationsManage, ReportsRead,
        AuditRead, FilesRead, FilesManage
    ];
}
