import type { ExperienceRole } from '../../types/erp';

export type BackendTenantType = 'Platform' | 'Pharmacy' | 'Pharmaceutical';
export type BackendTenantTypeCode = 0 | 1 | 2;
export type RawTenantType = BackendTenantType | BackendTenantTypeCode | string | number;

export type BackendTenantStatus = 'PendingSetup' | 'Active' | 'Suspended' | 'Deactivated';
export type BackendTenantStatusCode = 0 | 1 | 2 | 3;
export type RawTenantStatus = BackendTenantStatus | BackendTenantStatusCode | string | number;

export const TENANT_TYPE_CODES: Record<BackendTenantType, BackendTenantTypeCode> = {
  Platform: 0,
  Pharmacy: 1,
  Pharmaceutical: 2,
};

export const TENANT_STATUS_CODES: Record<BackendTenantStatus, BackendTenantStatusCode> = {
  PendingSetup: 0,
  Active: 1,
  Suspended: 2,
  Deactivated: 3,
};

export function normalizeTenantType(value: RawTenantType | null | undefined): BackendTenantType {
  if (value === 0 || value === '0' || String(value).toLowerCase() === 'platform') {
    return 'Platform';
  }
  if (value === 1 || value === '1' || String(value).toLowerCase() === 'pharmacy') {
    return 'Pharmacy';
  }
  if (value === 2 || value === '2' || String(value).toLowerCase() === 'pharmaceutical') {
    return 'Pharmaceutical';
  }
  return 'Platform';
}

export function toTenantTypeCode(value: BackendTenantType | BackendTenantTypeCode): BackendTenantTypeCode {
  if (typeof value === 'number') return value;
  return TENANT_TYPE_CODES[value];
}

export function normalizeTenantStatus(value: RawTenantStatus | null | undefined): BackendTenantStatus {
  if (value === 0 || value === '0' || String(value).toLowerCase() === 'pendingsetup') {
    return 'PendingSetup';
  }
  if (value === 1 || value === '1' || String(value).toLowerCase() === 'active') {
    return 'Active';
  }
  if (value === 2 || value === '2' || String(value).toLowerCase() === 'suspended') {
    return 'Suspended';
  }
  if (value === 3 || value === '3' || String(value).toLowerCase() === 'deactivated') {
    return 'Deactivated';
  }
  return 'PendingSetup';
}

export function toTenantStatusCode(
  value: BackendTenantStatus | BackendTenantStatusCode
): BackendTenantStatusCode {
  if (typeof value === 'number') return value;
  return TENANT_STATUS_CODES[value];
}

export function formatTenantStatusLabel(status: RawTenantStatus): string {
  const norm = normalizeTenantStatus(status);
  if (norm === 'PendingSetup') return 'Pending Setup';
  return norm;
}

export function formatTenantTypeLabel(type: RawTenantType): string {
  return normalizeTenantType(type);
}

export interface AuthUserDto {
  id: string;
  email: string;
  fullName: string;
  tenantId: string | null;
  tenantType: RawTenantType;
  isActive: boolean;
  mustChangePassword: boolean;
  roles: string[];
  permissions: string[];
  createdAtUtc: string;
  lastLoginAtUtc: string | null;
}

export interface AuthResponseDto {
  accessToken: string;
  refreshToken: string;
  accessTokenExpiresAtUtc: string;
  refreshTokenExpiresAtUtc: string;
  mustChangePassword: boolean;
  user: AuthUserDto;
}

export interface LoginRequestDto {
  email: string;
  password: string;
  deviceInfo?: string;
}

export interface ApiEnvelope<T> {
  success: boolean;
  data: T | null;
  message?: string | null;
}

export interface PagedResponse<T> {
  items: T[];
  page: number;
  pageSize: number;
  totalCount: number;
  totalPages: number;
}

export function resolveExperienceForUser(
  user: Pick<AuthUserDto, 'tenantType' | 'tenantId' | 'roles'> | null | undefined
): ExperienceRole {
  if (!user) return 'login';
  const normalizedType = normalizeTenantType(user.tenantType);
  if (normalizedType === 'Platform' || (!user.tenantId && user.roles.some((r) => /super\s*admin/i.test(r)))) {
    return 'super_admin';
  }
  if (normalizedType === 'Pharmacy') {
    return 'pharmacy_admin';
  }
  if (normalizedType === 'Pharmaceutical') {
    return 'pharmaceutical_admin';
  }
  return 'login';
}
