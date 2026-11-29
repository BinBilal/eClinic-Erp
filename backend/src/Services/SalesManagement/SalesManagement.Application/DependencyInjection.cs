using eClinic.SalesManagement.Contracts;
using eClinic.SharedContracts.Tenancy;
using eClinic.SharedKernel.Results;
using FluentValidation;
using Microsoft.Extensions.DependencyInjection;

namespace eClinic.SalesManagement.Application;

public interface ISalesService
{
    Task<Result<PagedResponse<SaleInvoiceDto>>> GetSalesAsync(string? paymentStatus, string? search, DateTime? fromUtc, DateTime? toUtc, int page, int pageSize, CancellationToken ct = default);
    Task<Result<SaleInvoiceDto>> GetByIdAsync(Guid id, CancellationToken ct = default);
    Task<Result<SaleReceiptDto>> GetReceiptAsync(Guid id, CancellationToken ct = default);
    Task<Result<SaleInvoiceDto>> CreateSaleAsync(CreateSaleRequest request, CancellationToken ct = default);
    Task<Result<SaleInvoiceDto>> RecordPaymentAsync(Guid id, RecordSalePaymentRequest request, CancellationToken ct = default);
    Task<Result<SaleInvoiceDto>> VoidSaleAsync(Guid id, CancellationToken ct = default);
}

public interface ISalesInventoryClient
{
    Task<Result> DeductFefoAsync(string referenceNumber, IReadOnlyList<SaleLineItemRequest> items, CancellationToken ct = default);
    Task<Result> RestoreStockAsync(string referenceNumber, IReadOnlyList<SaleLineItemRequest> items, CancellationToken ct = default);
}

public interface ISalesFinanceClient
{
    Task<Result> RecordSaleAsync(string invoiceNumber, string customerName, decimal grandTotal, decimal amountPaid, string paymentMethod, CancellationToken ct = default);
    Task<Result> RecordCustomerPaymentAsync(string customerName, decimal amount, string paymentMethod, string referenceNumber, CancellationToken ct = default);
}

public interface ISalesCustomerClient
{
    Task<Result> RecordCustomerSaleAsync(Guid customerId, string invoiceNumber, decimal grandTotal, decimal amountPaid, CancellationToken ct = default);
    Task<Result> RecordCustomerPaymentAsync(Guid customerId, decimal amount, string referenceNumber, string? notes, CancellationToken ct = default);
}

public sealed class CreateSaleValidator : AbstractValidator<CreateSaleRequest>
{
    public CreateSaleValidator()
    {
        RuleFor(x => x.CustomerName).NotEmpty().MaximumLength(180);
        RuleFor(x => x.PaymentMethod).NotEmpty().MaximumLength(40);
        RuleFor(x => x.InvoiceDiscount).GreaterThanOrEqualTo(0);
        RuleFor(x => x.Items).NotEmpty();
        RuleForEach(x => x.Items).ChildRules(i =>
        {
            i.RuleFor(x => x.ProductId).NotEmpty();
            i.RuleFor(x => x.ProductName).NotEmpty().MaximumLength(200);
            i.RuleFor(x => x.Quantity).GreaterThan(0);
            i.RuleFor(x => x.UnitPrice).GreaterThan(0);
            i.RuleFor(x => x.Discount).GreaterThanOrEqualTo(0);
        });
    }
}

public static class DependencyInjection
{
    public static IServiceCollection AddSalesManagementApplication(this IServiceCollection services)
    {
        services.AddValidatorsFromAssembly(typeof(DependencyInjection).Assembly);
        return services;
    }
}
