using eClinic.SharedKernel.Primitives;

namespace eClinic.ProductManagement.Domain.Entities;

public class ProductCategory : TenantEntity
{
    public string Name { get; set; } = string.Empty;
    public string Description { get; set; } = string.Empty;
}

public class Product : TenantEntity
{
    public string Sku { get; set; } = string.Empty;
    public string Barcode { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string GenericName { get; set; } = string.Empty;
    public Guid? CategoryId { get; set; }
    public string Category { get; set; } = string.Empty;
    public string Manufacturer { get; set; } = string.Empty;
    public string DosageForm { get; set; } = string.Empty;
    public string Unit { get; set; } = "Box";
    public decimal CostPrice { get; set; }
    public decimal SellPrice { get; set; }
    public int MinimumStock { get; set; } = 15;
    public bool RequiresPrescription { get; set; }
    public bool IsActive { get; set; } = true;
}
