using eClinic.SharedKernel.Primitives;

namespace eClinic.CustomerManagement.Domain.Entities;

public class Customer : TenantEntity
{
    public string FullName { get; set; } = string.Empty;
    public string CustomerType { get; set; } = "Individual"; // Individual (Pharmacy) or Pharmacy/Clinic (Pharmaceutical)
    public string Phone { get; set; } = string.Empty;
    public string Email { get; set; } = string.Empty;
    public string Address { get; set; } = string.Empty;
    public decimal BalanceReceivable { get; set; }
    public decimal TotalPurchases { get; set; }
    public bool IsActive { get; set; } = true;
    public ICollection<CustomerBalanceTransaction> Transactions { get; set; } = [];
}

public class CustomerBalanceTransaction : TenantEntity
{
    public Guid CustomerId { get; set; }
    public Customer Customer { get; set; } = null!;
    public string TransactionType { get; set; } = "Sale"; // Sale, Payment, Adjustment
    public decimal Amount { get; set; }
    public decimal BalanceAfter { get; set; }
    public string ReferenceNumber { get; set; } = string.Empty;
    public string Notes { get; set; } = string.Empty;
    public DateTime OccurredAtUtc { get; set; } = DateTime.UtcNow;
}
