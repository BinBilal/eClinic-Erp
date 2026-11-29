using eClinic.SharedContracts.Tenancy;
using eClinic.SharedKernel.Primitives;

namespace eClinic.PlatformAdministration.Domain.Entities;

public enum ApplicationReviewStatus
{
    Submitted = 0,
    UnderReview = 1,
    Approved = 2,
    Rejected = 3
}

public class BusinessApplication : AggregateRoot
{
    public string ReferenceNumber { get; set; } = string.Empty;
    public string BusinessName { get; set; } = string.Empty;
    public TenantType BusinessType { get; set; }
    public string OwnerName { get; set; } = string.Empty;
    public string Email { get; set; } = string.Empty;
    public string Phone { get; set; } = string.Empty;
    public string City { get; set; } = string.Empty;
    public string Address { get; set; } = string.Empty;
    public string RegistrationNumber { get; set; } = string.Empty;
    public string LicenseNumber { get; set; } = string.Empty;
    public string Notes { get; set; } = string.Empty;
    public ApplicationReviewStatus Status { get; set; } = ApplicationReviewStatus.Submitted;
    public string? RejectionReason { get; set; }
    public Guid? ProvisionedTenantId { get; set; }
    public Guid? ProvisionedAdminUserId { get; set; }
    public string? ProvisionedAdminEmail { get; set; }
    public string WhatsAppCredentialDispatchStatus { get; set; } = "Pending";
    public DateTime? ReviewedAtUtc { get; set; }
    public Guid? ReviewedByUserId { get; set; }
}

public class PlatformSetting : Entity
{
    public string PlatformName { get; set; } = "eClinic by MI'AH ICT Solutions";
    public string SupportEmail { get; set; } = "info@miahict.so";
    public string SupportPhone { get; set; } = "+252 61 000 0000";
    public int DefaultExpiryAlertDays { get; set; } = 60;
    public int DefaultLowStockThresholdPharmacy { get; set; } = 15;
    public int DefaultLowStockThresholdPharmaceutical { get; set; } = 40;
    public bool EnforceFirstLoginPasswordChange { get; set; } = true;
    public bool AllowPublicApplications { get; set; } = true;
}

public class CredentialDispatchLog : Entity
{
    public Guid ApplicationId { get; set; }
    public Guid TenantId { get; set; }
    public Guid UserId { get; set; }
    public string RecipientPhone { get; set; } = string.Empty;
    public string RecipientEmail { get; set; } = string.Empty;
    public string Channel { get; set; } = "WhatsApp (Simulated)";
    public string DeliveryStatus { get; set; } = "Dispatched";
    public DateTime DispatchedAtUtc { get; set; } = DateTime.UtcNow;
}
