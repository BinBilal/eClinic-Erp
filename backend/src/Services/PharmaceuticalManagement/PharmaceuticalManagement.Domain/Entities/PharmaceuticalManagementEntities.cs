using eClinic.SharedKernel.Primitives;

namespace eClinic.PharmaceuticalManagement.Domain.Entities;

public class PharmaceuticalProfile : TenantEntity
{
    public string CompanyName { get; set; } = string.Empty;
    public string WholesaleLicenseNumber { get; set; } = string.Empty;
    public string OperationsManager { get; set; } = string.Empty;
    public string Phone { get; set; } = string.Empty;
    public string City { get; set; } = string.Empty;
    public string Address { get; set; } = string.Empty;
    public decimal DefaultCreditLimit { get; set; } = 15000m;
    public int LowStockThreshold { get; set; } = 40;
    public int ExpiryAlertDays { get; set; } = 60;
}

public class WarehouseZone : TenantEntity
{
    public string ZoneCode { get; set; } = string.Empty;
    public string ZoneName { get; set; } = string.Empty;
    public bool IsColdChain { get; set; }
    public string TemperatureRange { get; set; } = "15°C - 25°C";
    public int CapacityUnits { get; set; } = 10000;
    public bool IsActive { get; set; } = true;
}
