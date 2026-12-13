using eClinic.SharedContracts.Tenancy;
using eClinic.SharedKernel.Primitives;

namespace eClinic.TenantManagement.Domain.Entities;

public class Tenant : AggregateRoot
{
    public Tenant() { }

    public Tenant(Guid id)
    {
        if (id != Guid.Empty) Id = id;
    }

    public string Code { get; set; } = string.Empty;
    public string BusinessName { get; set; } = string.Empty;
    public string Slug { get; set; } = string.Empty;
    public TenantType BusinessType { get; set; }
    public TenantStatus Status { get; set; } = TenantStatus.Active;
    public string OwnerName { get; set; } = string.Empty;
    public string ContactEmail { get; set; } = string.Empty;
    public string ContactPhone { get; set; } = string.Empty;
    public string City { get; set; } = string.Empty;
    public string Address { get; set; } = string.Empty;
    public string RegistrationNumber { get; set; } = string.Empty;
    public string LicenseNumber { get; set; } = string.Empty;

    public TenantConfiguration Configuration { get; set; } = new();
    public ICollection<TenantMembership> Memberships { get; set; } = [];
}

public class TenantMembership : Entity
{
    public Guid TenantId { get; set; }
    public Tenant Tenant { get; set; } = null!;
    public Guid UserId { get; set; }
    public string Email { get; set; } = string.Empty;
    public string RoleName { get; set; } = string.Empty;
    public bool IsPrimaryAdmin { get; set; }
    public bool IsActive { get; set; } = true;
}

public class TenantConfiguration : Entity
{
    public Guid TenantId { get; set; }
    public Tenant Tenant { get; set; } = null!;
    public int ExpiryAlertDays { get; set; } = 60;
    public int LowStockThresholdDefault { get; set; } = 15;
    public string CurrencyCode { get; set; } = "USD";
}
