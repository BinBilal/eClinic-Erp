namespace eClinic.CustomerManagement.Contracts;

public sealed record CreateCustomerRequest(
    string FullName,
    string CustomerType,
    string Phone,
    string? Email,
    string? Address);

public sealed record UpdateCustomerRequest(
    string FullName,
    string CustomerType,
    string Phone,
    string? Email,
    string? Address,
    bool IsActive);

public sealed record RecordCustomerSaleRequest(
    Guid CustomerId,
    string InvoiceNumber,
    decimal GrandTotal,
    decimal AmountPaid);

public sealed record RecordCustomerPaymentRequest(
    decimal Amount,
    string ReferenceNumber,
    string? Notes);

public sealed record CustomerDto(
    Guid Id,
    Guid TenantId,
    string FullName,
    string CustomerType,
    string Phone,
    string Email,
    string Address,
    decimal BalanceReceivable,
    decimal TotalPurchases,
    bool IsActive,
    DateTime CreatedAtUtc);

public sealed record CustomerTransactionDto(
    Guid Id,
    Guid CustomerId,
    string TransactionType,
    decimal Amount,
    decimal BalanceAfter,
    string ReferenceNumber,
    string Notes,
    DateTime OccurredAtUtc);
