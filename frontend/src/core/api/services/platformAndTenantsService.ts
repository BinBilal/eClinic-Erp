import { apiRequest, buildQuery } from '../apiClient';
import type { BackendTenantTypeCode, PagedResponse } from '../../auth/authTypes';
import type {
  ApproveApplicationResultDto,
  BusinessApplicationDto,
  CreateTenantRequest,
  PlatformDashboardDto,
  PlatformSettingsDto,
  PublicApplicationStatusDto,
  SubmitBusinessApplicationRequest,
  TenantResponse,
  UpdatePlatformSettingsRequest,
  UpdateTenantRequest,
  UpdateTenantStatusRequest,
} from './types';

export const tenantsService = {
  getAll: (businessType?: BackendTenantTypeCode): Promise<TenantResponse[]> =>
    apiRequest(`/api/tenants${buildQuery({ businessType })}`),

  getMe: (): Promise<TenantResponse> => apiRequest('/api/tenants/me'),

  getById: (tenantId: string): Promise<TenantResponse> =>
    apiRequest(`/api/tenants/${tenantId}`),

  create: (payload: CreateTenantRequest): Promise<TenantResponse> =>
    apiRequest('/api/tenants', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  update: (tenantId: string, payload: UpdateTenantRequest): Promise<TenantResponse> =>
    apiRequest(`/api/tenants/${tenantId}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  updateStatus: (tenantId: string, payload: UpdateTenantStatusRequest): Promise<TenantResponse> =>
    apiRequest(`/api/tenants/${tenantId}/status`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
};

export const platformService = {
  // Public endpoints
  submitApplication: (
    payload: SubmitBusinessApplicationRequest
  ): Promise<BusinessApplicationDto> =>
    apiRequest('/api/platform/applications', {
      method: 'POST',
      body: JSON.stringify(payload),
      skipAuth: true,
    }),

  getApplicationStatus: (referenceNumber: string): Promise<PublicApplicationStatusDto> =>
    apiRequest(`/api/platform/applications/status${buildQuery({ referenceNumber })}`, {
      skipAuth: true,
    }),

  // Super Admin endpoints
  listApplications: (params?: {
    status?: string;
    businessType?: BackendTenantTypeCode;
    search?: string;
    page?: number;
    pageSize?: number;
  }): Promise<PagedResponse<BusinessApplicationDto>> =>
    apiRequest(`/api/platform/applications${buildQuery(params ?? {})}`),

  getApplicationById: (id: string): Promise<BusinessApplicationDto> =>
    apiRequest(`/api/platform/applications/${id}`),

  markUnderReview: (id: string): Promise<BusinessApplicationDto> =>
    apiRequest(`/api/platform/applications/${id}/review`, { method: 'POST' }),

  approveApplication: (id: string): Promise<ApproveApplicationResultDto> =>
    apiRequest(`/api/platform/applications/${id}/approve`, { method: 'POST' }),

  rejectApplication: (id: string, reason: string): Promise<BusinessApplicationDto> =>
    apiRequest(`/api/platform/applications/${id}/reject`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    }),

  getDashboard: (): Promise<PlatformDashboardDto> => apiRequest('/api/platform/dashboard'),

  getSettings: (): Promise<PlatformSettingsDto> => apiRequest('/api/platform/settings'),

  updateSettings: (payload: UpdatePlatformSettingsRequest): Promise<PlatformSettingsDto> =>
    apiRequest('/api/platform/settings', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
};
