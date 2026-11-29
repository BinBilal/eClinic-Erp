namespace eClinic.PharmacyManagement.Contracts;

public sealed record UpsertPharmacyProfileRequest(
    string PharmacyName,
    string LicenseNumber,
    string PharmacistInCharge,
    string Phone,
    string City,
    string Address,
    bool LaboratoryEnabled,
    bool PosReceiptsEnabled,
    int LowStockThreshold,
    int ExpiryAlertDays);

public sealed record CreatePharmacyBranchRequest(
    string BranchCode,
    string BranchName,
    string City,
    string Address,
    string Phone,
    bool IsPrimary);

public sealed record UpdatePharmacyBranchRequest(
    string BranchName,
    string City,
    string Address,
    string Phone,
    bool IsPrimary,
    bool IsActive);

public sealed record PharmacyProfileDto(
    Guid Id,
    Guid TenantId,
    string PharmacyName,
    string LicenseNumber,
    string PharmacistInCharge,
    string Phone,
    string City,
    string Address,
    bool LaboratoryEnabled,
    bool PosReceiptsEnabled,
    int LowStockThreshold,
    int ExpiryAlertDays);

public sealed record PharmacyBranchDto(
    Guid Id,
    Guid TenantId,
    string BranchCode,
    string BranchName,
    string City,
    string Address,
    string Phone,
    bool IsPrimary,
    bool IsActive);
