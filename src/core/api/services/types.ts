import type {
  BackendTenantStatus,
  BackendTenantStatusCode,
  BackendTenantType,
  BackendTenantTypeCode,
  RawTenantStatus,
  RawTenantType,
} from '../../auth/authTypes';

// ==========================================
// 1. Identity & Access Control Contracts
// ==========================================
export interface RoleDto {
  id: string;
  name: string;
  description: string;
  isSystemRole: boolean;
  tenantId: string | null;
  permissions: string[];
}

export interface PermissionDto {
  id: string;
  code: string;
  module: string;
  description: string;
}

export interface SessionDto {
  id: string;
  userId: string;
  tenantId: string | null;
  ipAddress: string;
  userAgent: string;
  startedAtUtc: string;
  lastActivityAtUtc: string;
  isRevoked: boolean;
}

export interface LoginHistoryDto {
  id: string;
  userId: string | null;
  attemptedEmail: string;
  succeeded: boolean;
  failureReason: string | null;
  ipAddress: string;
  occurredAtUtc: string;
}

export interface SecurityEventDto {
  id: string;
  userId: string | null;
  tenantId: string | null;
  eventType: string;
  description: string;
  ipAddress: string;
  occurredAtUtc: string;
}

export interface CreateUserRequest {
  email: string;
  fullName: string;
  password: string;
  tenantId: string | null;
  tenantType: BackendTenantTypeCode | BackendTenantType;
  roles: string[];
  mustChangePassword?: boolean;
}

export interface UpdateUserRequest {
  fullName: string;
  isActive: boolean;
}

export interface ChangePasswordRequest {
  currentPassword: string;
  newPassword: string;
}

export interface CompleteFirstLoginRequest {
  currentPassword: string;
  newPassword: string;
}

export interface ResetPasswordRequest {
  userId: string;
  newTemporaryPassword: string;
  forceChangeOnNextLogin?: boolean;
}

export interface CreateRoleRequest {
  name: string;
  description: string;
  tenantId?: string | null;
}

export interface UpdateRoleRequest {
  name: string;
  description: string;
}

// ==========================================
// 2. Tenant Management Contracts
// ==========================================
export interface TenantResponse {
  id: string;
  code: string;
  businessName: string;
  slug: string;
  businessType: RawTenantType;
  status: RawTenantStatus;
  ownerName: string;
  contactEmail: string;
  contactPhone: string;
  city: string;
  address: string;
  registrationNumber: string;
  licenseNumber: string;
  expiryAlertDays: number;
  lowStockThresholdDefault: number;
  currencyCode: string;
  createdAtUtc: string;
}

export interface CreateTenantRequest {
  businessName: string;
  businessType: BackendTenantTypeCode;
  ownerName: string;
  contactEmail: string;
  contactPhone: string;
  city: string;
  address: string;
  registrationNumber: string;
  licenseNumber: string;
}

export interface UpdateTenantRequest {
  businessName: string;
  ownerName: string;
  contactPhone: string;
  city: string;
  address: string;
  expiryAlertDays: number;
  lowStockThresholdDefault: number;
}

export interface UpdateTenantStatusRequest {
  status: BackendTenantStatusCode | BackendTenantStatus;
}

// ==========================================
// 3. Platform Administration Contracts
// ==========================================
export interface SubmitBusinessApplicationRequest {
  businessName: string;
  businessType: BackendTenantTypeCode;
  ownerName: string;
  email: string;
  phone: string;
  city: string;
  address: string;
  registrationNumber: string;
  licenseNumber: string;
  notes?: string | null;
}

export interface BusinessApplicationDto {
  id: string;
  referenceNumber: string;
  businessName: string;
  businessType: RawTenantType;
  ownerName: string;
  email: string;
  phone: string;
  city: string;
  address: string;
  registrationNumber: string;
  licenseNumber: string;
  status: string;
  rejectionReason: string | null;
  provisionedTenantId: string | null;
  whatsAppCredentialDispatchStatus: string;
  createdAtUtc: string;
  reviewedAtUtc: string | null;
}

export interface PublicApplicationStatusDto {
  referenceNumber: string;
  businessName: string;
  businessType: RawTenantType;
  status: string;
  rejectionReason: string | null;
  submittedAtUtc: string;
  reviewedAtUtc: string | null;
}

export interface ApproveApplicationResultDto {
  application: BusinessApplicationDto;
  provisionedTenantId: string;
  tenantCode: string;
  adminEmail: string;
  temporaryPassword: string;
  mustChangePasswordOnFirstLogin: boolean;
  whatsAppDispatchStatus: string;
}

export interface PlatformSettingsDto {
  id: string;
  platformName: string;
  supportEmail: string;
  supportPhone: string;
  defaultExpiryAlertDays: number;
  defaultLowStockThresholdPharmacy: number;
  defaultLowStockThresholdPharmaceutical: number;
  enforceFirstLoginPasswordChange: boolean;
  allowPublicApplications: boolean;
}

export type UpdatePlatformSettingsRequest = Omit<PlatformSettingsDto, 'id'>;

export interface PlatformDashboardDto {
  totalApplications: number;
  pendingApplications: number;
  approvedApplications: number;
  rejectedApplications: number;
  activePharmacyTenants: number;
  activePharmaceuticalTenants: number;
  suspendedTenants: number;
}

// ==========================================
// 4. Pharmacy & Pharmaceutical Operations
// ==========================================
export interface PharmacyProfileDto {
  id: string;
  tenantId: string;
  pharmacyName: string;
  licenseNumber: string;
  pharmacistInCharge: string;
  phone: string;
  city: string;
  address: string;
  laboratoryEnabled: boolean;
  posReceiptsEnabled: boolean;
  lowStockThreshold: number;
  expiryAlertDays: number;
}

export type UpsertPharmacyProfileRequest = Omit<PharmacyProfileDto, 'id' | 'tenantId'>;

export interface PharmacyBranchDto {
  id: string;
  tenantId: string;
  branchCode: string;
  branchName: string;
  city: string;
  address: string;
  phone: string;
  isPrimary: boolean;
  isActive: boolean;
}

export interface CreatePharmacyBranchRequest {
  branchCode: string;
  branchName: string;
  city: string;
  address: string;
  phone: string;
  isPrimary: boolean;
}

export interface UpdatePharmacyBranchRequest {
  branchName: string;
  city: string;
  address: string;
  phone: string;
  isPrimary: boolean;
  isActive: boolean;
}

export interface PharmaceuticalProfileDto {
  id: string;
  tenantId: string;
  companyName: string;
  wholesaleLicenseNumber: string;
  operationsManager: string;
  phone: string;
  city: string;
  address: string;
  defaultCreditLimit: number;
  lowStockThreshold: number;
  expiryAlertDays: number;
}

export type UpsertPharmaceuticalProfileRequest = Omit<PharmaceuticalProfileDto, 'id' | 'tenantId'>;

export interface WarehouseZoneDto {
  id: string;
  tenantId: string;
  zoneCode: string;
  zoneName: string;
  isColdChain: boolean;
  temperatureRange: string;
  capacityUnits: number;
  isActive: boolean;
}

export interface CreateWarehouseZoneRequest {
  zoneCode: string;
  zoneName: string;
  isColdChain: boolean;
  temperatureRange: string;
  capacityUnits: number;
}

export interface UpdateWarehouseZoneRequest {
  zoneName: string;
  isColdChain: boolean;
  temperatureRange: string;
  capacityUnits: number;
  isActive: boolean;
}

// ==========================================
// 5. Products & Inventory Contracts
// ==========================================
export interface ProductCategoryDto {
  id: string;
  name: string;
  description: string;
}

export interface ProductDto {
  id: string;
  tenantId: string;
  sku: string;
  barcode: string;
  name: string;
  genericName: string;
  categoryId: string | null;
  category: string;
  manufacturer: string;
  dosageForm: string;
  unit: string;
  costPrice: number;
  sellPrice: number;
  minimumStock: number;
  requiresPrescription: boolean;
  isActive: boolean;
  createdAtUtc: string;
}

export interface CreateProductRequest {
  sku: string;
  barcode?: string | null;
  name: string;
  genericName: string;
  categoryId?: string | null;
  category: string;
  manufacturer: string;
  dosageForm: string;
  unit: string;
  costPrice: number;
  sellPrice: number;
  minimumStock: number;
  requiresPrescription: boolean;
}

export interface UpdateProductRequest {
  barcode?: string | null;
  name: string;
  genericName: string;
  categoryId?: string | null;
  category: string;
  manufacturer: string;
  dosageForm: string;
  unit: string;
  costPrice: number;
  sellPrice: number;
  minimumStock: number;
  requiresPrescription: boolean;
  isActive: boolean;
}

export interface InventoryBatchDto {
  id: string;
  tenantId: string;
  productId: string;
  productName: string;
  batchNumber: string;
  expiryDate: string;
  quantityOnHand: number;
  minimumStockLevel: number;
  unitCost: number;
  warehouseLocation: string;
  receivedDate: string;
  expiryStatus: string;
}

export interface AddInventoryBatchRequest {
  productId: string;
  productName: string;
  batchNumber: string;
  expiryDate: string;
  quantity: number;
  minimumStockLevel: number;
  unitCost: number;
  warehouseLocation?: string | null;
  referenceNumber?: string | null;
}

export interface AdjustStockRequest {
  batchId: string;
  quantityDelta: number;
  reason: string;
}

export interface ProductStockSummaryDto {
  productId: string;
  productName: string;
  totalQuantityOnHand: number;
  availableNonExpiredQuantity: number;
  minimumStockLevel: number;
  isLowStock: boolean;
  nearestExpiryDate: string | null;
}

export interface StockMovementDto {
  id: string;
  productId: string;
  productName: string;
  batchNumber: string;
  movementType: string;
  quantityDelta: number;
  balanceAfter: number;
  referenceNumber: string;
  note: string;
  occurredAtUtc: string;
}

// ==========================================
// 6. Sales, Purchasing & Customers
// ==========================================
export interface SaleLineItemRequest {
  productId: string;
  productName: string;
  quantity: number;
  unitPrice: number;
  discount: number;
}

export interface CreateSaleRequest {
  customerId?: string | null;
  customerName: string;
  paymentMethod: string;
  amountPaid?: number | null;
  invoiceDiscount: number;
  notes?: string | null;
  items: SaleLineItemRequest[];
}

export interface SaleLineItemDto {
  id: string;
  productId: string;
  productName: string;
  quantity: number;
  unitPrice: number;
  discount: number;
  lineTotal: number;
}

export interface SaleInvoiceDto {
  id: string;
  tenantId: string;
  invoiceNumber: string;
  receiptNumber: string;
  customerId: string | null;
  customerName: string;
  subtotal: number;
  discountTotal: number;
  grandTotal: number;
  amountPaid: number;
  balanceDue: number;
  paymentMethod: string;
  paymentStatus: string;
  saleDateUtc: string;
  notes: string;
  items: SaleLineItemDto[];
}

export interface SaleReceiptDto {
  invoiceNumber: string;
  receiptNumber: string;
  saleDateUtc: string;
  customerName: string;
  paymentMethod: string;
  paymentStatus: string;
  subtotal: number;
  discountTotal: number;
  grandTotal: number;
  amountPaid: number;
  balanceDue: number;
  items: SaleLineItemDto[];
}

export interface SupplierDto {
  id: string;
  tenantId: string;
  name: string;
  contactPerson: string;
  phone: string;
  email: string;
  address: string;
  balancePayable: number;
  isActive: boolean;
  createdAtUtc: string;
}

export interface CreateSupplierRequest {
  name: string;
  contactPerson: string;
  phone: string;
  email?: string | null;
  address?: string | null;
}

export interface UpdateSupplierRequest extends CreateSupplierRequest {
  isActive: boolean;
}

export interface PurchaseOrderItemRequest {
  productId: string;
  productName: string;
  batchNumber: string;
  expiryDate: string;
  quantity: number;
  unitCost: number;
}

export interface CreatePurchaseOrderRequest {
  supplierId: string;
  notes?: string | null;
  items: PurchaseOrderItemRequest[];
}

export interface PurchaseOrderItemDto {
  id: string;
  productId: string;
  productName: string;
  batchNumber: string;
  expiryDate: string;
  quantity: number;
  receivedQuantity: number;
  unitCost: number;
  lineTotal: number;
}

export interface PurchaseOrderDto {
  id: string;
  tenantId: string;
  poNumber: string;
  supplierId: string;
  supplierName: string;
  status: string;
  totalAmount: number;
  goodsReceived: boolean;
  receivedAtUtc: string | null;
  notes: string;
  createdAtUtc: string;
  items: PurchaseOrderItemDto[];
}

export interface CustomerDto {
  id: string;
  tenantId: string;
  fullName: string;
  customerType: string;
  phone: string;
  email: string;
  address: string;
  balanceReceivable: number;
  totalPurchases: number;
  isActive: boolean;
  createdAtUtc: string;
}

export interface CreateCustomerRequest {
  fullName: string;
  customerType: string;
  phone: string;
  email?: string | null;
  address?: string | null;
}

export interface UpdateCustomerRequest extends CreateCustomerRequest {
  isActive: boolean;
}

export interface CustomerTransactionDto {
  id: string;
  customerId: string;
  transactionType: string;
  amount: number;
  balanceAfter: number;
  referenceNumber: string;
  notes: string;
  occurredAtUtc: string;
}

// ==========================================
// 7. Finance, Laboratory, Notifications, Reports, Audit, Files
// ==========================================
export interface ExpenseDto {
  id: string;
  tenantId: string;
  category: string;
  description: string;
  amount: number;
  paymentMethod: string;
  referenceNumber: string;
  expenseDate: string;
  createdAtUtc: string;
}

export interface CreateExpenseRequest {
  category: string;
  description: string;
  amount: number;
  paymentMethod: string;
  expenseDate: string;
}

export interface LedgerEntryDto {
  id: string;
  entryType: string;
  amount: number;
  paidAmount: number;
  counterparty: string;
  paymentMethod: string;
  referenceNumber: string;
  notes: string;
  occurredAtUtc: string;
}

export interface RecordFinancePaymentRequest {
  paymentDirection: 'CustomerPayment' | 'SupplierPayment';
  counterparty: string;
  amount: number;
  paymentMethod: string;
  referenceNumber: string;
  notes?: string | null;
}

export interface FinanceTrendPointDto {
  label: string;
  revenue: number;
  expenses: number;
  netProfit: number;
}

export interface FinanceOverviewDto {
  period: string;
  totalRevenue: number;
  totalExpenses: number;
  netProfit: number;
  totalReceivables: number;
  totalPayables: number;
  revenueChangePercent: number;
  expenseChangePercent: number;
  profitChangePercent: number;
  series: FinanceTrendPointDto[];
}

export interface LabPatientDto {
  id: string;
  tenantId: string;
  patientCode: string;
  fullName: string;
  age: number;
  gender: string;
  phone: string;
  notes: string;
  createdAtUtc: string;
}

export interface CreateLabPatientRequest {
  fullName: string;
  age: number;
  gender: string;
  phone: string;
  notes?: string | null;
}

export interface LabTestDto {
  id: string;
  tenantId: string;
  requestNumber: string;
  patientId: string;
  patientCode: string;
  patientName: string;
  patientPhone: string;
  testName: string;
  testCategory: string;
  requestedByClinician: string;
  status: string;
  resultSummary: string | null;
  resultValues: string | null;
  referenceRange: string | null;
  clinicalNotes: string | null;
  answeredAtUtc: string | null;
  reportGenerated: boolean;
  reportFileId: string | null;
  reportFileName: string | null;
  whatsAppDeliveryStatus: string;
  whatsAppSharedAtUtc: string | null;
  createdAtUtc: string;
}

export interface CreateLabTestRequest {
  patientId: string;
  testName: string;
  testCategory: string;
  requestedByClinician?: string | null;
}

export interface RecordLabResultsRequest {
  resultSummary: string;
  resultValues: string;
  referenceRange?: string | null;
  clinicalNotes?: string | null;
}

export interface LabReportPreviewDto {
  requestNumber: string;
  patientCode: string;
  patientName: string;
  patientAge: number;
  patientGender: string;
  patientPhone: string;
  testName: string;
  testCategory: string;
  resultSummary: string;
  resultValues: string;
  referenceRange: string;
  clinicalNotes: string;
  generatedAtUtc: string;
  reportFileId: string | null;
  reportFileName: string | null;
  whatsAppDeliveryStatus: string;
}

export interface InAppNotificationDto {
  id: string;
  tenantId: string | null;
  targetUserId: string | null;
  title: string;
  message: string;
  severity: string;
  category: string;
  isRead: boolean;
  readAtUtc: string | null;
  createdAtUtc: string;
}

export interface CreateInAppNotificationRequest {
  tenantId?: string | null;
  targetUserId?: string | null;
  title: string;
  message: string;
  severity?: string;
  category?: string;
}

export interface ReportDefinitionDto {
  code: string;
  title: string;
  category: string;
  scope: string;
  description: string;
  supportedPeriods: string[];
}

export interface ReportExecutionLogDto {
  id: string;
  tenantId: string | null;
  scope: string;
  reportCode: string;
  reportTitle: string;
  periodFilter: string;
  requestedByEmail: string;
  executedAtUtc: string;
}

export interface PlatformReportMetricsDto {
  totalApplications: number;
  pendingApplications: number;
  approvedApplications: number;
  rejectedApplications: number;
  activePharmacyTenants: number;
  activePharmaceuticalTenants: number;
  suspendedTenants: number;
}

export interface TenantReportMetricsDto {
  totalRevenue: number;
  totalExpenses: number;
  netProfit: number;
  totalReceivables: number;
  totalPayables: number;
  totalProductsInStock: number;
  lowStockCount: number;
  expiringSoonCount: number;
  expiredCount: number;
  recentSalesCount: number;
  recentSalesTotal: number;
  labTotalTests: number;
  labCompletedTests: number;
  labPendingTests: number;
}

export interface ReportSummaryDto {
  scope: string;
  period: string;
  generatedAtUtc: string;
  platform: PlatformReportMetricsDto | null;
  tenant: TenantReportMetricsDto | null;
  availableReports: ReportDefinitionDto[];
}

export interface AuditTrailEntryDto {
  id: string;
  tenantId: string | null;
  scope: string;
  actorUserId: string | null;
  actorEmail: string;
  actorRole: string;
  module: string;
  action: string;
  resource: string;
  resourceId: string;
  description: string;
  timestampUtc: string;
}

export interface RecentActionDto {
  id: string;
  module: string;
  action: string;
  resource: string;
  actorEmail: string;
  description: string;
  timestampUtc: string;
}

export interface StoredFileDto {
  id: string;
  tenantId: string | null;
  scope: string;
  originalFileName: string;
  category: string;
  contentType: string;
  sizeBytes: number;
  sha256Checksum: string;
  uploadedByEmail: string;
  createdAtUtc: string;
}
