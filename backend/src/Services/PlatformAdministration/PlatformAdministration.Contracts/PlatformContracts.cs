using eClinic.SharedContracts.Tenancy;

namespace eClinic.PlatformAdministration.Contracts;

public sealed record SubmitBusinessApplicationRequest(
    string BusinessName,
    TenantType BusinessType,
    string OwnerName,
    string Email,
    string Phone,
    string City,
    string Address,
    string RegistrationNumber,
    string LicenseNumber,
    string? Notes = null);

public sealed record RejectApplicationRequest(string Reason);

public sealed record UpdatePlatformSettingsRequest(
    string PlatformName,
    string SupportEmail,
    string SupportPhone,
    int DefaultExpiryAlertDays,
    int DefaultLowStockThresholdPharmacy,
    int DefaultLowStockThresholdPharmaceutical,
    bool EnforceFirstLoginPasswordChange,
    bool AllowPublicApplications);

public sealed record BusinessApplicationDto(
    Guid Id,
    string ReferenceNumber,
    string BusinessName,
    TenantType BusinessType,
    string OwnerName,
    string Email,
    string Phone,
    string City,
    string Address,
    string RegistrationNumber,
    string LicenseNumber,
    string Status,
    string? RejectionReason,
    Guid? ProvisionedTenantId,
    string WhatsAppCredentialDispatchStatus,
    DateTime CreatedAtUtc,
    DateTime? ReviewedAtUtc);

public sealed record PublicApplicationStatusDto(
    string ReferenceNumber,
    string BusinessName,
    TenantType BusinessType,
    string Status,
    string? RejectionReason,
    DateTime SubmittedAtUtc,
    DateTime? ReviewedAtUtc);

public sealed record ApproveApplicationResultDto(
    BusinessApplicationDto Application,
    Guid ProvisionedTenantId,
    string TenantCode,
    string AdminEmail,
    string TemporaryPassword,
    bool MustChangePasswordOnFirstLogin,
    string WhatsAppDispatchStatus);

public sealed record PlatformSettingsDto(
    Guid Id,
    string PlatformName,
    string SupportEmail,
    string SupportPhone,
    int DefaultExpiryAlertDays,
    int DefaultLowStockThresholdPharmacy,
    int DefaultLowStockThresholdPharmaceutical,
    bool EnforceFirstLoginPasswordChange,
    bool AllowPublicApplications);

public sealed record PlatformDashboardDto(
    int TotalApplications,
    int PendingApplications,
    int ApprovedApplications,
    int RejectedApplications,
    int ActivePharmacyTenants,
    int ActivePharmaceuticalTenants,
    int SuspendedTenants);
