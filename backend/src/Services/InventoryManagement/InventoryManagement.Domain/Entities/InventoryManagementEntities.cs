using eClinic.SharedKernel.Primitives;

namespace eClinic.InventoryManagement.Domain.Entities;

public enum StockMovementType
{
    Purchase = 1,
    Sale = 2,
    Adjustment = 3,
    Return = 4,
    ExpiredWriteOff = 5
}

public class InventoryBatch : TenantEntity
{
    public Guid ProductId { get; set; }
    public string ProductName { get; set; } = string.Empty;
    public string BatchNumber { get; set; } = string.Empty;
    public DateOnly ExpiryDate { get; set; }
    public int QuantityOnHand { get; set; }
    public int MinimumStockLevel { get; set; } = 15;
    public decimal UnitCost { get; set; }
    public string WarehouseLocation { get; set; } = "Main Store";
    public DateOnly ReceivedDate { get; set; } = DateOnly.FromDateTime(DateTime.UtcNow);
}

public class StockMovement : TenantEntity
{
    public Guid ProductId { get; set; }
    public Guid? BatchId { get; set; }
    public string ProductName { get; set; } = string.Empty;
    public string BatchNumber { get; set; } = string.Empty;
    public StockMovementType MovementType { get; set; }
    public int QuantityDelta { get; set; }
    public int BalanceAfter { get; set; }
    public string ReferenceNumber { get; set; } = string.Empty;
    public string Note { get; set; } = string.Empty;
    public DateTime OccurredAtUtc { get; set; } = DateTime.UtcNow;
}
