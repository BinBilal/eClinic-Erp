using eClinic.PurchasingManagement.Contracts;
using eClinic.SharedContracts.Tenancy;
using eClinic.SharedKernel.Results;
using FluentValidation;
using Microsoft.Extensions.DependencyInjection;

namespace eClinic.PurchasingManagement.Application;

public interface IPurchasingService
{
    Task<Result<PagedResponse<SupplierDto>>> GetSuppliersAsync(string? search, int page, int pageSize, CancellationToken ct = default);
    Task<Result<SupplierDto>> CreateSupplierAsync(CreateSupplierRequest request, CancellationToken ct = default);
    Task<Result<SupplierDto>> UpdateSupplierAsync(Guid id, UpdateSupplierRequest request, CancellationToken ct = default);
    Task<Result> DeleteSupplierAsync(Guid id, CancellationToken ct = default);

    Task<Result<PagedResponse<PurchaseOrderDto>>> GetOrdersAsync(string? status, int page, int pageSize, CancellationToken ct = default);
    Task<Result<PurchaseOrderDto>> GetOrderByIdAsync(Guid id, CancellationToken ct = default);
    Task<Result<PurchaseOrderDto>> CreateOrderAsync(CreatePurchaseOrderRequest request, CancellationToken ct = default);
    Task<Result<PurchaseOrderDto>> ReceiveOrderAsync(Guid orderId, ReceiveGoodsRequest? request, CancellationToken ct = default);
}

public interface IPurchasingInventoryClient
{
    Task<Result> ReceivePurchasedStockAsync(string poNumber, IReadOnlyList<PurchaseOrderItemDto> items, CancellationToken ct = default);
}

public interface IPurchasingFinanceClient
{
    Task<Result> RecordPurchaseAsync(string poNumber, string supplierName, decimal totalAmount, CancellationToken ct = default);
}

public sealed class CreateSupplierValidator : AbstractValidator<CreateSupplierRequest>
{
    public CreateSupplierValidator()
    {
        RuleFor(x => x.Name).NotEmpty().MaximumLength(180);
        RuleFor(x => x.ContactPerson).NotEmpty().MaximumLength(140);
        RuleFor(x => x.Phone).NotEmpty().MaximumLength(40);
    }
}

public sealed class CreatePurchaseOrderValidator : AbstractValidator<CreatePurchaseOrderRequest>
{
    public CreatePurchaseOrderValidator()
    {
        RuleFor(x => x.SupplierId).NotEmpty();
        RuleFor(x => x.Items).NotEmpty();
        RuleForEach(x => x.Items).ChildRules(i =>
        {
            i.RuleFor(x => x.ProductId).NotEmpty();
            i.RuleFor(x => x.ProductName).NotEmpty().MaximumLength(200);
            i.RuleFor(x => x.BatchNumber).NotEmpty().MaximumLength(64);
            i.RuleFor(x => x.Quantity).GreaterThan(0);
            i.RuleFor(x => x.UnitCost).GreaterThan(0);
        });
    }
}

public static class DependencyInjection
{
    public static IServiceCollection AddPurchasingManagementApplication(this IServiceCollection services)
    {
        services.AddValidatorsFromAssembly(typeof(DependencyInjection).Assembly);
        return services;
    }
}
