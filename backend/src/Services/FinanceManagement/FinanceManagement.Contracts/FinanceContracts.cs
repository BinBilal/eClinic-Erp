namespace eClinic.FinanceManagement.Contracts;

public sealed record CreateExpenseRequest(
    string Category,
    string Description,
    decimal Amount,
    string PaymentMethod,
    DateOnly ExpenseDate);

public sealed record RecordPaymentRequest(
    string PaymentDirection, // CustomerPayment | SupplierPayment
    string Counterparty,
    decimal Amount,
    string PaymentMethod,
    string ReferenceNumber,
    string? Notes);

public sealed record InternalSaleFinanceRequest(
    string InvoiceNumber,
    string CustomerName,
    decimal GrandTotal,
    decimal AmountPaid,
    string PaymentMethod);

public sealed record InternalPurchaseFinanceRequest(
    string PoNumber,
    string SupplierName,
    decimal TotalAmount);

public sealed record ExpenseDto(
    Guid Id,
    Guid TenantId,
    string Category,
    string Description,
    decimal Amount,
    string PaymentMethod,
    string ReferenceNumber,
    DateOnly ExpenseDate,
    DateTime CreatedAtUtc);

public sealed record LedgerEntryDto(
    Guid Id,
    string EntryType,
    decimal Amount,
    decimal PaidAmount,
    string Counterparty,
    string PaymentMethod,
    string ReferenceNumber,
    string Notes,
    DateTime OccurredAtUtc);

public sealed record FinanceTrendPointDto(
    string Label,
    decimal Revenue,
    decimal Expenses,
    decimal NetProfit);

public sealed record FinanceOverviewDto(
    string Period,
    decimal TotalRevenue,
    decimal TotalExpenses,
    decimal NetProfit,
    decimal TotalReceivables,
    decimal TotalPayables,
    decimal RevenueChangePercent,
    decimal ExpenseChangePercent,
    decimal ProfitChangePercent,
    IReadOnlyList<FinanceTrendPointDto> Series);
