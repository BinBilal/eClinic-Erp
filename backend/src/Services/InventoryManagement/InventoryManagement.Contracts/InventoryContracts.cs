namespace eClinic.InventoryManagement.Contracts;

public sealed record AddInventoryBatchRequest(
    Guid ProductId,
    string ProductName,
    string BatchNumber,
    DateOnly ExpiryDate,
    int Quantity,
    int MinimumStockLevel,
    decimal UnitCost,
    string? WarehouseLocation,
    string? ReferenceNumber);

public sealed record AdjustStockRequest(
    Guid BatchId,
    int QuantityDelta,
    string Reason);

public sealed record DeductStockItemRequest(
    Guid ProductId,
    string ProductName,
    int Quantity);

public sealed record DeductStockBatchRequest(
    string ReferenceNumber,
    IReadOnlyList<DeductStockItemRequest> Items);

public sealed record ReceivePurchasedBatchItem(
    Guid ProductId,
    string ProductName,
    string BatchNumber,
    DateOnly ExpiryDate,
    int Quantity,
    decimal UnitCost);

public sealed record ReceiveStockRequest(
    string ReferenceNumber,
    IReadOnlyList<ReceivePurchasedBatchItem> Items);

public sealed record InventoryBatchDto(
    Guid Id,
    Guid TenantId,
    Guid ProductId,
    string ProductName,
    string BatchNumber,
    DateOnly ExpiryDate,
    int QuantityOnHand,
    int MinimumStockLevel,
    decimal UnitCost,
    string WarehouseLocation,
    DateOnly ReceivedDate,
    string ExpiryStatus);

public sealed record ProductStockSummaryDto(
    Guid ProductId,
    string ProductName,
    int TotalQuantityOnHand,
    int AvailableNonExpiredQuantity,
    int MinimumStockLevel,
    bool IsLowStock,
    DateOnly? NearestExpiryDate);

public sealed record StockMovementDto(
    Guid Id,
    Guid ProductId,
    string ProductName,
    string BatchNumber,
    string MovementType,
    int QuantityDelta,
    int BalanceAfter,
    string ReferenceNumber,
    string Note,
    DateTime OccurredAtUtc);
