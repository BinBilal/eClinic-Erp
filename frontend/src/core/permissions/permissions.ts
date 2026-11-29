export const PERMISSIONS = {
  PLATFORM_DASHBOARD_READ: 'platform.dashboard.read',
  PLATFORM_CONFIG_MANAGE: 'platform.config.manage',
  APPLICATIONS_REVIEW: 'applications.review',
  TENANTS_READ: 'tenants.read',
  TENANTS_MANAGE: 'tenants.manage',
  USERS_READ: 'users.read',
  USERS_MANAGE: 'users.manage',
  ROLES_READ: 'roles.read',
  ROLES_MANAGE: 'roles.manage',
  SESSIONS_MANAGE: 'sessions.manage',
  SECURITY_READ: 'security.read',
  PRODUCTS_READ: 'products.read',
  PRODUCTS_MANAGE: 'products.manage',
  INVENTORY_READ: 'inventory.read',
  INVENTORY_MANAGE: 'inventory.manage',
  SALES_READ: 'sales.read',
  SALES_CREATE: 'sales.create',
  SALES_MANAGE: 'sales.manage',
  PURCHASING_READ: 'purchasing.read',
  PURCHASING_MANAGE: 'purchasing.manage',
  CUSTOMERS_READ: 'customers.read',
  CUSTOMERS_MANAGE: 'customers.manage',
  FINANCE_READ: 'finance.read',
  FINANCE_MANAGE: 'finance.manage',
  LABORATORY_READ: 'laboratory.read',
  LABORATORY_MANAGE: 'laboratory.manage',
  NOTIFICATIONS_READ: 'notifications.read',
  NOTIFICATIONS_MANAGE: 'notifications.manage',
  REPORTS_READ: 'reports.read',
  AUDIT_READ: 'audit.read',
  FILES_READ: 'files.read',
  FILES_MANAGE: 'files.manage',
} as const;

export type PermissionCode = (typeof PERMISSIONS)[keyof typeof PERMISSIONS];

export function hasPermission(granted: readonly string[] | undefined | null, required: PermissionCode): boolean {
  if (!granted || granted.length === 0) return false;
  return granted.includes(required);
}

export function hasAnyPermission(
  granted: readonly string[] | undefined | null,
  required: readonly PermissionCode[]
): boolean {
  if (!granted || granted.length === 0) return false;
  return required.some((code) => granted.includes(code));
}

export function hasAllPermissions(
  granted: readonly string[] | undefined | null,
  required: readonly PermissionCode[]
): boolean {
  if (!granted || granted.length === 0) return false;
  return required.every((code) => granted.includes(code));
}
