using eClinic.SharedKernel.Primitives;

namespace eClinic.PurchasingManagement.Domain.Entities;

public enum PurchaseOrderStatus
{
    Draft = 0,
    Ordered = 1,
    PartiallyReceived = 2,
    Received = 3,
    Cancelled = 4
}

/// <summary>
/// Authoritative owner of Supplier records across eClinic ERP (not duplicated in CustomerManagement).
/// </summary>
public class Supplier : TenantEntity
{
    public string Name { get; set; } = string.Empty;
    public string ContactPerson { get; set; } = string.Empty;
    public string Phone { get; set; } = string.Empty;
    public string Email { get; set; } = string.Empty;
    public string Address { get; set; } = string.Empty;
    public decimal BalancePayable { get; set; }
    public bool IsActive { get; set; } = true;
}

public class PurchaseOrder : TenantEntity
{
    public string PoNumber { get; set; } = string.Empty;
    public Guid SupplierId { get; set; }
    public Supplier Supplier { get; set; } = null!;
    public string SupplierName { get; set; } = string.Empty;
    public PurchaseOrderStatus Status { get; set; } = PurchaseOrderStatus.Ordered;
    public decimal TotalAmount { get; set; }
    public bool GoodsReceived { get; set; }
    public DateTime? ReceivedAtUtc { get; set; }
    public string Notes { get; set; } = string.Empty;
    public ICollection<PurchaseOrderItem> Items { get; set; } = [];
}

public class PurchaseOrderItem : Entity
{
    public Guid PurchaseOrderId { get; set; }
    public PurchaseOrder PurchaseOrder { get; set; } = null!;
    public Guid ProductId { get; set; }
    public string ProductName { get; set; } = string.Empty;
    public string BatchNumber { get; set; } = string.Empty;
    public DateOnly ExpiryDate { get; set; }
    public int Quantity { get; set; }
    public int ReceivedQuantity { get; set; }
    public decimal UnitCost { get; set; }
    public decimal LineTotal { get; set; }
}
