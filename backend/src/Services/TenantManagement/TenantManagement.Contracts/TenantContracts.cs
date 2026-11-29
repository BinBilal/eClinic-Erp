using eClinic.SharedContracts.Tenancy;

namespace eClinic.TenantManagement.Contracts;

public sealed record CreateTenantRequest(
    string BusinessName,
    TenantType BusinessType,
    string OwnerName,
    string ContactEmail,
    string ContactPhone,
    string City,
    string Address,
    string RegistrationNumber,
    string LicenseNumber);

public sealed record UpdateTenantRequest(
    string BusinessName,
    string OwnerName,
    string ContactPhone,
    string City,
    string Address,
    int ExpiryAlertDays,
    int LowStockThresholdDefault);

public sealed record UpdateTenantStatusRequest(TenantStatus Status);

public sealed record AddTenantMemberRequest(Guid UserId, string Email, string RoleName, bool IsPrimaryAdmin);

public sealed record TenantResponse(
    Guid Id,
    string Code,
    string BusinessName,
    string Slug,
    TenantType BusinessType,
    TenantStatus Status,
    string OwnerName,
    string ContactEmail,
    string ContactPhone,
    string City,
    string Address,
    string RegistrationNumber,
    string LicenseNumber,
    int ExpiryAlertDays,
    int LowStockThresholdDefault,
    string CurrencyCode,
    DateTime CreatedAtUtc);

public sealed record TenantMembershipValidationResponse(
    bool IsValid,
    Guid TenantId,
    TenantType BusinessType,
    TenantStatus Status,
    string RoleName);
