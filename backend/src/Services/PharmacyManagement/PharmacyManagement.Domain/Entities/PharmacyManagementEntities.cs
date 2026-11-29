using eClinic.SharedKernel.Primitives;

namespace eClinic.PharmacyManagement.Domain.Entities;

public class PharmacyProfile : TenantEntity
{
    public string PharmacyName { get; set; } = string.Empty;
    public string LicenseNumber { get; set; } = string.Empty;
    public string PharmacistInCharge { get; set; } = string.Empty;
    public string Phone { get; set; } = string.Empty;
    public string City { get; set; } = string.Empty;
    public string Address { get; set; } = string.Empty;
    public bool LaboratoryEnabled { get; set; } = true;
    public bool PosReceiptsEnabled { get; set; } = true;
    public int LowStockThreshold { get; set; } = 15;
    public int ExpiryAlertDays { get; set; } = 60;
}

public class PharmacyBranch : TenantEntity
{
    public string BranchCode { get; set; } = string.Empty;
    public string BranchName { get; set; } = string.Empty;
    public string City { get; set; } = string.Empty;
    public string Address { get; set; } = string.Empty;
    public string Phone { get; set; } = string.Empty;
    public bool IsPrimary { get; set; }
    public bool IsActive { get; set; } = true;
}
