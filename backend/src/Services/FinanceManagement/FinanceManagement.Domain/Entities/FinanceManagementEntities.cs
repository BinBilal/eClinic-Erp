using eClinic.SharedKernel.Primitives;

namespace eClinic.FinanceManagement.Domain.Entities;

public enum LedgerEntryType
{
    Income = 1,
    Expense = 2,
    CustomerPayment = 3,
    SupplierPayment = 4,
    PurchasePayable = 5
}

public class ExpenseRecord : TenantEntity
{
    public string Category { get; set; } = string.Empty;
    public string Description { get; set; } = string.Empty;
    public decimal Amount { get; set; }
    public string PaymentMethod { get; set; } = "Cash";
    public string ReferenceNumber { get; set; } = string.Empty;
    public DateOnly ExpenseDate { get; set; } = DateOnly.FromDateTime(DateTime.UtcNow);
}

public class FinancialLedgerEntry : TenantEntity
{
    public LedgerEntryType EntryType { get; set; }
    public decimal Amount { get; set; }
    public decimal PaidAmount { get; set; }
    public string Counterparty { get; set; } = string.Empty;
    public string PaymentMethod { get; set; } = "Cash";
    public string ReferenceNumber { get; set; } = string.Empty;
    public string Notes { get; set; } = string.Empty;
    public DateTime OccurredAtUtc { get; set; } = DateTime.UtcNow;
}
