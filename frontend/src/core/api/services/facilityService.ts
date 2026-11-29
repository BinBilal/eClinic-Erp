import { apiRequest } from '../apiClient';
import type {
  CreatePharmacyBranchRequest,
  CreateWarehouseZoneRequest,
  PharmaceuticalProfileDto,
  PharmacyBranchDto,
  PharmacyProfileDto,
  UpdatePharmacyBranchRequest,
  UpdateWarehouseZoneRequest,
  UpsertPharmaceuticalProfileRequest,
  UpsertPharmacyProfileRequest,
  WarehouseZoneDto,
} from './types';

export const pharmacyService = {
  getProfile: (): Promise<PharmacyProfileDto> => apiRequest('/api/pharmacy/profile'),

  updateProfile: (payload: UpsertPharmacyProfileRequest): Promise<PharmacyProfileDto> =>
    apiRequest('/api/pharmacy/profile', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  getBranches: (): Promise<PharmacyBranchDto[]> => apiRequest('/api/pharmacy/branches'),

  createBranch: (payload: CreatePharmacyBranchRequest): Promise<PharmacyBranchDto> =>
    apiRequest('/api/pharmacy/branches', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateBranch: (branchId: string, payload: UpdatePharmacyBranchRequest): Promise<PharmacyBranchDto> =>
    apiRequest(`/api/pharmacy/branches/${branchId}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  deleteBranch: (branchId: string): Promise<unknown> =>
    apiRequest(`/api/pharmacy/branches/${branchId}`, { method: 'DELETE' }),
};

export const pharmaceuticalService = {
  getProfile: (): Promise<PharmaceuticalProfileDto> => apiRequest('/api/pharmaceutical/profile'),

  updateProfile: (payload: UpsertPharmaceuticalProfileRequest): Promise<PharmaceuticalProfileDto> =>
    apiRequest('/api/pharmaceutical/profile', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  getZones: (): Promise<WarehouseZoneDto[]> => apiRequest('/api/pharmaceutical/warehouse-zones'),

  createZone: (payload: CreateWarehouseZoneRequest): Promise<WarehouseZoneDto> =>
    apiRequest('/api/pharmaceutical/warehouse-zones', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateZone: (zoneId: string, payload: UpdateWarehouseZoneRequest): Promise<WarehouseZoneDto> =>
    apiRequest(`/api/pharmaceutical/warehouse-zones/${zoneId}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  deleteZone: (zoneId: string): Promise<unknown> =>
    apiRequest(`/api/pharmaceutical/warehouse-zones/${zoneId}`, { method: 'DELETE' }),
};
