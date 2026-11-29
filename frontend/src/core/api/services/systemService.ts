import {
  apiDownloadBlob,
  apiRequest,
  apiUpload,
  buildQuery,
  triggerBlobDownload,
} from '../apiClient';
import type { PagedResponse } from '../../auth/authTypes';
import type {
  AuditTrailEntryDto,
  CreateInAppNotificationRequest,
  InAppNotificationDto,
  RecentActionDto,
  ReportDefinitionDto,
  ReportExecutionLogDto,
  ReportSummaryDto,
  StoredFileDto,
} from './types';

export const notificationsService = {
  list: (params?: {
    unreadOnly?: boolean;
    page?: number;
    pageSize?: number;
  }): Promise<PagedResponse<InAppNotificationDto>> =>
    apiRequest(`/api/notifications${buildQuery(params ?? {})}`),

  getUnreadCount: (): Promise<number> => apiRequest('/api/notifications/unread-count'),

  create: (payload: CreateInAppNotificationRequest): Promise<InAppNotificationDto> =>
    apiRequest('/api/notifications', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  markAsRead: (id: string): Promise<unknown> =>
    apiRequest(`/api/notifications/${id}/read`, { method: 'POST' }),

  markAllAsRead: (): Promise<unknown> =>
    apiRequest('/api/notifications/read-all', { method: 'POST' }),
};

export const reportsService = {
  getCatalog: (): Promise<ReportDefinitionDto[]> => apiRequest('/api/reports/catalog'),

  getSummary: (period = 'monthly'): Promise<ReportSummaryDto> =>
    apiRequest(`/api/reports/summary${buildQuery({ period })}`),

  execute: (reportCode: string, periodFilter = 'monthly'): Promise<ReportSummaryDto> =>
    apiRequest('/api/reports/execute', {
      method: 'POST',
      body: JSON.stringify({ reportCode, periodFilter }),
    }),

  getExecutions: (params?: {
    page?: number;
    pageSize?: number;
  }): Promise<PagedResponse<ReportExecutionLogDto>> =>
    apiRequest(`/api/reports/executions${buildQuery(params ?? {})}`),
};

export const auditService = {
  list: (params?: {
    module?: string;
    action?: string;
    search?: string;
    fromUtc?: string;
    toUtc?: string;
    page?: number;
    pageSize?: number;
  }): Promise<PagedResponse<AuditTrailEntryDto>> =>
    apiRequest(`/api/audit${buildQuery(params ?? {})}`),

  getRecent: (limit = 10): Promise<RecentActionDto[]> =>
    apiRequest(`/api/audit/recent${buildQuery({ limit })}`),
};

export const filesService = {
  list: (params?: {
    category?: string;
    page?: number;
    pageSize?: number;
  }): Promise<PagedResponse<StoredFileDto>> =>
    apiRequest(`/api/files${buildQuery(params ?? {})}`),

  upload: (file: File, category = 'general'): Promise<StoredFileDto> => {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('category', category);
    return apiUpload('/api/files/upload', formData);
  },

  download: async (id: string, fallbackFileName?: string): Promise<void> => {
    const result = await apiDownloadBlob(`/api/files/${id}/download`, fallbackFileName || 'document');
    triggerBlobDownload(result.blob, result.fileName);
  },

  delete: (id: string): Promise<unknown> =>
    apiRequest(`/api/files/${id}`, { method: 'DELETE' }),
};
