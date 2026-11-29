namespace eClinic.SalesManagement.Contracts;

public sealed record SaleLineItemRequest(
    Guid ProductId,
    string ProductName,
    int Quantity,
    decimal UnitPrice,
    decimal Discount);

public sealed record CreateSaleRequest(
    Guid? CustomerId,
    string CustomerName,
    string PaymentMethod,
    decimal? AmountPaid,
    decimal InvoiceDiscount,
    string? Notes,
    IReadOnlyList<SaleLineItemRequest> Items);

public sealed record RecordSalePaymentRequest(decimal Amount, string PaymentMethod);

public sealed record SaleLineItemDto(
    Guid Id,
    Guid ProductId,
    string ProductName,
    int Quantity,
    decimal UnitPrice,
    decimal Discount,
    decimal LineTotal);

public sealed record SaleInvoiceDto(
    Guid Id,
    Guid TenantId,
    string InvoiceNumber,
    string ReceiptNumber,
    Guid? CustomerId,
    string CustomerName,
    decimal Subtotal,
    decimal DiscountTotal,
    decimal GrandTotal,
    decimal AmountPaid,
    decimal BalanceDue,
    string PaymentMethod,
    string PaymentStatus,
    DateTime SaleDateUtc,
    string Notes,
    IReadOnlyList<SaleLineItemDto> Items);

public sealed record SaleReceiptDto(
    string InvoiceNumber,
    string ReceiptNumber,
    DateTime SaleDateUtc,
    string CustomerName,
    string PaymentMethod,
    string PaymentStatus,
    decimal Subtotal,
    decimal DiscountTotal,
    decimal GrandTotal,
    decimal AmountPaid,
    decimal BalanceDue,
    IReadOnlyList<SaleLineItemDto> Items);
