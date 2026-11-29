namespace eClinic.PharmaceuticalManagement.Contracts;

public sealed record UpsertPharmaceuticalProfileRequest(
    string CompanyName,
    string WholesaleLicenseNumber,
    string OperationsManager,
    string Phone,
    string City,
    string Address,
    decimal DefaultCreditLimit,
    int LowStockThreshold,
    int ExpiryAlertDays);

public sealed record CreateWarehouseZoneRequest(
    string ZoneCode,
    string ZoneName,
    bool IsColdChain,
    string TemperatureRange,
    int CapacityUnits);

public sealed record UpdateWarehouseZoneRequest(
    string ZoneName,
    bool IsColdChain,
    string TemperatureRange,
    int CapacityUnits,
    bool IsActive);

public sealed record PharmaceuticalProfileDto(
    Guid Id,
    Guid TenantId,
    string CompanyName,
    string WholesaleLicenseNumber,
    string OperationsManager,
    string Phone,
    string City,
    string Address,
    decimal DefaultCreditLimit,
    int LowStockThreshold,
    int ExpiryAlertDays);

public sealed record WarehouseZoneDto(
    Guid Id,
    Guid TenantId,
    string ZoneCode,
    string ZoneName,
    bool IsColdChain,
    string TemperatureRange,
    int CapacityUnits,
    bool IsActive);
