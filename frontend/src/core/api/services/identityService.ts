import { apiRequest, buildQuery, tokenStorage } from '../apiClient';
import type { AuthResponseDto, AuthUserDto, LoginRequestDto } from '../../auth/authTypes';
import type {
  ChangePasswordRequest,
  CompleteFirstLoginRequest,
  CreateRoleRequest,
  CreateUserRequest,
  LoginHistoryDto,
  PermissionDto,
  ResetPasswordRequest,
  RoleDto,
  SecurityEventDto,
  SessionDto,
  UpdateRoleRequest,
  UpdateUserRequest,
} from './types';

export const identityService = {
  // Auth
  login: async (payload: LoginRequestDto): Promise<AuthResponseDto> => {
    const data = await apiRequest<AuthResponseDto>('/api/identity/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
      skipAuth: true,
    });
    tokenStorage.setSession(data);
    return data;
  },

  refresh: async (refreshToken: string): Promise<AuthResponseDto> => {
    const data = await apiRequest<AuthResponseDto>('/api/identity/auth/refresh', {
      method: 'POST',
      body: JSON.stringify({ refreshToken }),
      skipAuth: true,
    });
    tokenStorage.setSession(data);
    return data;
  },

  logout: async (): Promise<void> => {
    const refreshToken = tokenStorage.getRefreshToken();
    try {
      if (tokenStorage.getAccessToken()) {
        await apiRequest<unknown>('/api/identity/auth/logout', {
          method: 'POST',
          body: JSON.stringify(refreshToken ? { refreshToken } : {}),
          retryOnUnauthorized: false,
        });
      }
    } finally {
      tokenStorage.clear();
    }
  },

  me: async (): Promise<AuthUserDto> => {
    const user = await apiRequest<AuthUserDto>('/api/identity/auth/me');
    tokenStorage.setStoredUser(user);
    return user;
  },

  // Password
  changePassword: (payload: ChangePasswordRequest): Promise<unknown> =>
    apiRequest('/api/identity/password/change', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  completeFirstLogin: (payload: CompleteFirstLoginRequest): Promise<unknown> =>
    apiRequest('/api/identity/password/complete-first-login', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  resetPassword: (payload: ResetPasswordRequest): Promise<unknown> =>
    apiRequest('/api/identity/password/reset', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  // Sessions
  getMySessions: (): Promise<SessionDto[]> => apiRequest('/api/identity/sessions/mine'),

  revokeSession: (sessionId: string): Promise<unknown> =>
    apiRequest(`/api/identity/sessions/${sessionId}/revoke`, { method: 'POST' }),

  // Users
  getUsers: (tenantId?: string | null): Promise<AuthUserDto[]> =>
    apiRequest(`/api/identity/users${buildQuery({ tenantId })}`),

  getUserById: (id: string): Promise<AuthUserDto> =>
    apiRequest(`/api/identity/users/${id}`),

  createUser: (payload: CreateUserRequest): Promise<AuthUserDto> =>
    apiRequest('/api/identity/users', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateUser: (id: string, payload: UpdateUserRequest): Promise<AuthUserDto> =>
    apiRequest(`/api/identity/users/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  activateUser: (id: string): Promise<unknown> =>
    apiRequest(`/api/identity/users/${id}/activate`, { method: 'POST' }),

  deactivateUser: (id: string): Promise<unknown> =>
    apiRequest(`/api/identity/users/${id}/deactivate`, { method: 'POST' }),

  assignUserRole: (id: string, roleName: string): Promise<unknown> =>
    apiRequest(`/api/identity/users/${id}/roles`, {
      method: 'POST',
      body: JSON.stringify({ roleName }),
    }),

  // Roles & Permissions
  getRoles: (): Promise<RoleDto[]> => apiRequest('/api/identity/roles'),

  createRole: (payload: CreateRoleRequest): Promise<RoleDto> =>
    apiRequest('/api/identity/roles', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateRole: (id: string, payload: UpdateRoleRequest): Promise<RoleDto> =>
    apiRequest(`/api/identity/roles/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  deleteRole: (id: string): Promise<unknown> =>
    apiRequest(`/api/identity/roles/${id}`, { method: 'DELETE' }),

  assignRolePermissions: (id: string, permissionCodes: string[]): Promise<RoleDto> =>
    apiRequest(`/api/identity/roles/${id}/permissions`, {
      method: 'PUT',
      body: JSON.stringify({ permissionCodes }),
    }),

  getPermissions: (): Promise<PermissionDto[]> => apiRequest('/api/identity/permissions'),

  // Security logs
  getLoginHistory: (): Promise<LoginHistoryDto[]> =>
    apiRequest('/api/identity/security/login-history'),

  getSecurityEvents: (): Promise<SecurityEventDto[]> =>
    apiRequest('/api/identity/security/events'),
};
