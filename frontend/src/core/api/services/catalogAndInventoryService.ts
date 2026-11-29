import { apiRequest, buildQuery } from '../apiClient';
import type { PagedResponse } from '../../auth/authTypes';
import type {
  AddInventoryBatchRequest,
  AdjustStockRequest,
  CreateProductRequest,
  InventoryBatchDto,
  ProductCategoryDto,
  ProductDto,
  ProductStockSummaryDto,
  StockMovementDto,
  UpdateProductRequest,
} from './types';

export const productsService = {
  list: (params?: {
    category?: string;
    search?: string;
    activeOnly?: boolean;
    page?: number;
    pageSize?: number;
  }): Promise<PagedResponse<ProductDto>> =>
    apiRequest(`/api/products${buildQuery(params ?? {})}`),

  getById: (id: string): Promise<ProductDto> => apiRequest(`/api/products/${id}`),

  create: (payload: CreateProductRequest): Promise<ProductDto> =>
    apiRequest('/api/products', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  update: (id: string, payload: UpdateProductRequest): Promise<ProductDto> =>
    apiRequest(`/api/products/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  archive: (id: string): Promise<unknown> =>
    apiRequest(`/api/products/${id}`, { method: 'DELETE' }),

  getCategories: (): Promise<ProductCategoryDto[]> => apiRequest('/api/products/categories'),

  createCategory: (name: string, description: string): Promise<ProductCategoryDto> =>
    apiRequest('/api/products/categories', {
      method: 'POST',
      body: JSON.stringify({ name, description }),
    }),
};

export const inventoryService = {
  getStockSummary: (params?: { search?: string; lowStockOnly?: boolean }): Promise<ProductStockSummaryDto[]> =>
    apiRequest(`/api/inventory/stock${buildQuery(params ?? {})}`),

  getBatches: (params?: {
    productId?: string;
    expiringWithinDays?: number;
    expiredOnly?: boolean;
    page?: number;
    pageSize?: number;
  }): Promise<PagedResponse<InventoryBatchDto>> =>
    apiRequest(`/api/inventory/batches${buildQuery(params ?? {})}`),

  addBatch: (payload: AddInventoryBatchRequest): Promise<InventoryBatchDto> =>
    apiRequest('/api/inventory/batches', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  adjustStock: (payload: AdjustStockRequest): Promise<InventoryBatchDto> =>
    apiRequest('/api/inventory/adjustments', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getMovements: (params?: {
    productId?: string;
    page?: number;
    pageSize?: number;
  }): Promise<PagedResponse<StockMovementDto>> =>
    apiRequest(`/api/inventory/movements${buildQuery(params ?? {})}`),
};
