namespace eClinic.ProductManagement.Contracts;

public sealed record CreateCategoryRequest(string Name, string Description);

public sealed record CreateProductRequest(
    string Sku,
    string? Barcode,
    string Name,
    string GenericName,
    Guid? CategoryId,
    string Category,
    string Manufacturer,
    string DosageForm,
    string Unit,
    decimal CostPrice,
    decimal SellPrice,
    int MinimumStock,
    bool RequiresPrescription);

public sealed record UpdateProductRequest(
    string? Barcode,
    string Name,
    string GenericName,
    Guid? CategoryId,
    string Category,
    string Manufacturer,
    string DosageForm,
    string Unit,
    decimal CostPrice,
    decimal SellPrice,
    int MinimumStock,
    bool RequiresPrescription,
    bool IsActive);

public sealed record ProductCategoryDto(Guid Id, string Name, string Description);

public sealed record ProductDto(
    Guid Id,
    Guid TenantId,
    string Sku,
    string Barcode,
    string Name,
    string GenericName,
    Guid? CategoryId,
    string Category,
    string Manufacturer,
    string DosageForm,
    string Unit,
    decimal CostPrice,
    decimal SellPrice,
    int MinimumStock,
    bool RequiresPrescription,
    bool IsActive,
    DateTime CreatedAtUtc);
