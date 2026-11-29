namespace eClinic.PurchasingManagement.Contracts;

public sealed record CreateSupplierRequest(
    string Name,
    string ContactPerson,
    string Phone,
    string? Email,
    string? Address);

public sealed record UpdateSupplierRequest(
    string Name,
    string ContactPerson,
    string Phone,
    string? Email,
    string? Address,
    bool IsActive);

public sealed record PurchaseOrderItemRequest(
    Guid ProductId,
    string ProductName,
    string BatchNumber,
    DateOnly ExpiryDate,
    int Quantity,
    decimal UnitCost);

public sealed record CreatePurchaseOrderRequest(
    Guid SupplierId,
    string? Notes,
    IReadOnlyList<PurchaseOrderItemRequest> Items);

public sealed record ReceiveGoodsRequest(string? Notes);

public sealed record SupplierDto(
    Guid Id,
    Guid TenantId,
    string Name,
    string ContactPerson,
    string Phone,
    string Email,
    string Address,
    decimal BalancePayable,
    bool IsActive,
    DateTime CreatedAtUtc);

public sealed record PurchaseOrderItemDto(
    Guid Id,
    Guid ProductId,
    string ProductName,
    string BatchNumber,
    DateOnly ExpiryDate,
    int Quantity,
    int ReceivedQuantity,
    decimal UnitCost,
    decimal LineTotal);

public sealed record PurchaseOrderDto(
    Guid Id,
    Guid TenantId,
    string PoNumber,
    Guid SupplierId,
    string SupplierName,
    string Status,
    decimal TotalAmount,
    bool GoodsReceived,
    DateTime? ReceivedAtUtc,
    string Notes,
    DateTime CreatedAtUtc,
    IReadOnlyList<PurchaseOrderItemDto> Items);
