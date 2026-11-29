using eClinic.SharedKernel.Primitives;

namespace eClinic.SalesManagement.Domain.Entities;

public enum SalePaymentStatus
{
    Paid = 1,
    Partial = 2,
    Pending = 3,
    Voided = 4
}

public class SaleInvoice : TenantEntity
{
    public string InvoiceNumber { get; set; } = string.Empty;
    public string ReceiptNumber { get; set; } = string.Empty;
    public Guid? CustomerId { get; set; }
    public string CustomerName { get; set; } = "Walk-in Customer";
    public decimal Subtotal { get; set; }
    public decimal DiscountTotal { get; set; }
    public decimal GrandTotal { get; set; }
    public decimal AmountPaid { get; set; }
    public decimal BalanceDue => Math.Max(0m, GrandTotal - AmountPaid);
    public string PaymentMethod { get; set; } = "Cash"; // Cash, MobileMoney, Card, Credit
    public SalePaymentStatus PaymentStatus { get; set; } = SalePaymentStatus.Paid;
    public DateTime SaleDateUtc { get; set; } = DateTime.UtcNow;
    public Guid? CashierUserId { get; set; }
    public string Notes { get; set; } = string.Empty;
    public ICollection<SaleLineItem> Items { get; set; } = [];
}

public class SaleLineItem : Entity
{
    public Guid SaleInvoiceId { get; set; }
    public SaleInvoice SaleInvoice { get; set; } = null!;
    public Guid ProductId { get; set; }
    public string ProductName { get; set; } = string.Empty;
    public int Quantity { get; set; }
    public decimal UnitPrice { get; set; }
    public decimal Discount { get; set; }
    public decimal LineTotal { get; set; }
}
