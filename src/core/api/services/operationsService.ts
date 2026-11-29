import { apiRequest, buildQuery } from '../apiClient';
import type { PagedResponse } from '../../auth/authTypes';
import type {
  CreateExpenseRequest,
  CreateLabPatientRequest,
  CreateLabTestRequest,
  ExpenseDto,
  FinanceOverviewDto,
  LabPatientDto,
  LabReportPreviewDto,
  LabTestDto,
  LedgerEntryDto,
  RecordFinancePaymentRequest,
  RecordLabResultsRequest,
} from './types';

export const financeService = {
  getOverview: (period: 'weekly' | 'monthly' | 'yearly' = 'monthly'): Promise<FinanceOverviewDto> =>
    apiRequest(`/api/finance/overview${buildQuery({ period })}`),

  listExpenses: (params?: {
    category?: string;
    search?: string;
    page?: number;
    pageSize?: number;
  }): Promise<PagedResponse<ExpenseDto>> =>
    apiRequest(`/api/finance/expenses${buildQuery(params ?? {})}`),

  createExpense: (payload: CreateExpenseRequest): Promise<ExpenseDto> =>
    apiRequest('/api/finance/expenses', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  deleteExpense: (id: string): Promise<unknown> =>
    apiRequest(`/api/finance/expenses/${id}`, { method: 'DELETE' }),

  listLedger: (params?: {
    entryType?: string;
    page?: number;
    pageSize?: number;
  }): Promise<PagedResponse<LedgerEntryDto>> =>
    apiRequest(`/api/finance/ledger${buildQuery(params ?? {})}`),

  recordPayment: (payload: RecordFinancePaymentRequest): Promise<LedgerEntryDto> =>
    apiRequest('/api/finance/payments', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
};

export const laboratoryService = {
  listPatients: (params?: {
    search?: string;
    page?: number;
    pageSize?: number;
  }): Promise<PagedResponse<LabPatientDto>> =>
    apiRequest(`/api/laboratory/patients${buildQuery(params ?? {})}`),

  createPatient: (payload: CreateLabPatientRequest): Promise<LabPatientDto> =>
    apiRequest('/api/laboratory/patients', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  deletePatient: (patientId: string): Promise<unknown> =>
    apiRequest(`/api/laboratory/patients/${patientId}`, { method: 'DELETE' }),

  listTests: (params?: {
    status?: string;
    search?: string;
    page?: number;
    pageSize?: number;
  }): Promise<PagedResponse<LabTestDto>> =>
    apiRequest(`/api/laboratory/tests${buildQuery(params ?? {})}`),

  registerTest: (payload: CreateLabTestRequest): Promise<LabTestDto> =>
    apiRequest('/api/laboratory/tests', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  recordResults: (testId: string, payload: RecordLabResultsRequest): Promise<LabTestDto> =>
    apiRequest(`/api/laboratory/tests/${testId}/results`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  generateReport: (testId: string): Promise<LabReportPreviewDto> =>
    apiRequest(`/api/laboratory/tests/${testId}/generate-report`, { method: 'POST' }),

  getReportPreview: (testId: string): Promise<LabReportPreviewDto> =>
    apiRequest(`/api/laboratory/tests/${testId}/report`),

  shareWhatsApp: (testId: string, recipientPhone?: string | null): Promise<LabTestDto> =>
    apiRequest(`/api/laboratory/tests/${testId}/share-whatsapp`, {
      method: 'POST',
      body: JSON.stringify({ recipientPhone: recipientPhone ?? null }),
    }),
};
