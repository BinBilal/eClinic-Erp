import { apiRequest, buildQuery } from '../apiClient';
import type { PagedResponse } from '../../auth/authTypes';
import type {
  CreateCustomerRequest,
  CreatePurchaseOrderRequest,
  CreateSaleRequest,
  CreateSupplierRequest,
  CustomerDto,
  CustomerTransactionDto,
  PurchaseOrderDto,
  SaleInvoiceDto,
  SaleReceiptDto,
  SupplierDto,
  UpdateCustomerRequest,
  UpdateSupplierRequest,
} from './types';

export const salesService = {
  list: (params?: {
    paymentStatus?: string;
    search?: string;
    fromUtc?: string;
    toUtc?: string;
    page?: number;
    pageSize?: number;
  }): Promise<PagedResponse<SaleInvoiceDto>> =>
    apiRequest(`/api/sales${buildQuery(params ?? {})}`),

  getById: (id: string): Promise<SaleInvoiceDto> => apiRequest(`/api/sales/${id}`),

  getReceipt: (id: string): Promise<SaleReceiptDto> => apiRequest(`/api/sales/${id}/receipt`),

  create: (payload: CreateSaleRequest): Promise<SaleInvoiceDto> =>
    apiRequest('/api/sales', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  recordPayment: (id: string, amount: number, paymentMethod: string): Promise<SaleInvoiceDto> =>
    apiRequest(`/api/sales/${id}/payments`, {
      method: 'POST',
      body: JSON.stringify({ amount, paymentMethod }),
    }),

  voidSale: (id: string): Promise<SaleInvoiceDto> =>
    apiRequest(`/api/sales/${id}/void`, { method: 'POST' }),
};

export const purchasingService = {
  listSuppliers: (params?: {
    search?: string;
    page?: number;
    pageSize?: number;
  }): Promise<PagedResponse<SupplierDto>> =>
    apiRequest(`/api/purchasing/suppliers${buildQuery(params ?? {})}`),

  createSupplier: (payload: CreateSupplierRequest): Promise<SupplierDto> =>
    apiRequest('/api/purchasing/suppliers', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateSupplier: (id: string, payload: UpdateSupplierRequest): Promise<SupplierDto> =>
    apiRequest(`/api/purchasing/suppliers/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  deleteSupplier: (id: string): Promise<unknown> =>
    apiRequest(`/api/purchasing/suppliers/${id}`, { method: 'DELETE' }),

  listOrders: (params?: {
    status?: string;
    page?: number;
    pageSize?: number;
  }): Promise<PagedResponse<PurchaseOrderDto>> =>
    apiRequest(`/api/purchasing/orders${buildQuery(params ?? {})}`),

  getOrderById: (id: string): Promise<PurchaseOrderDto> =>
    apiRequest(`/api/purchasing/orders/${id}`),

  createOrder: (payload: CreatePurchaseOrderRequest): Promise<PurchaseOrderDto> =>
    apiRequest('/api/purchasing/orders', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  receiveOrder: (id: string, notes?: string): Promise<PurchaseOrderDto> =>
    apiRequest(`/api/purchasing/orders/${id}/receive`, {
      method: 'POST',
      body: JSON.stringify({ notes: notes ?? null }),
    }),
};

export const customersService = {
  list: (params?: {
    search?: string;
    customerType?: string;
    page?: number;
    pageSize?: number;
  }): Promise<PagedResponse<CustomerDto>> =>
    apiRequest(`/api/customers${buildQuery(params ?? {})}`),

  getById: (id: string): Promise<CustomerDto> => apiRequest(`/api/customers/${id}`),

  create: (payload: CreateCustomerRequest): Promise<CustomerDto> =>
    apiRequest('/api/customers', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  update: (id: string, payload: UpdateCustomerRequest): Promise<CustomerDto> =>
    apiRequest(`/api/customers/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  delete: (id: string): Promise<unknown> =>
    apiRequest(`/api/customers/${id}`, { method: 'DELETE' }),

  getTransactions: (id: string): Promise<CustomerTransactionDto[]> =>
    apiRequest(`/api/customers/${id}/transactions`),

  recordPayment: (
    id: string,
    payload: { amount: number; referenceNumber: string; notes?: string | null }
  ): Promise<CustomerDto> =>
    apiRequest(`/api/customers/${id}/payments`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
};
