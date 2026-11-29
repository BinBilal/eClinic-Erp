using eClinic.InventoryManagement.Contracts;
using eClinic.SharedContracts.Tenancy;
using eClinic.SharedKernel.Results;
using FluentValidation;
using Microsoft.Extensions.DependencyInjection;

namespace eClinic.InventoryManagement.Application;

public interface IInventoryService
{
    Task<Result<IReadOnlyList<ProductStockSummaryDto>>> GetStockSummaryAsync(string? search, bool lowStockOnly, CancellationToken ct = default);
    Task<Result<PagedResponse<InventoryBatchDto>>> GetBatchesAsync(Guid? productId, int? expiringWithinDays, bool expiredOnly, int page, int pageSize, CancellationToken ct = default);
    Task<Result<InventoryBatchDto>> AddBatchAsync(AddInventoryBatchRequest request, CancellationToken ct = default);
    Task<Result<InventoryBatchDto>> AdjustStockAsync(AdjustStockRequest request, CancellationToken ct = default);
    Task<Result> DeductStockFefoAsync(DeductStockBatchRequest request, CancellationToken ct = default);
    Task<Result> RestoreStockAsync(string referenceNumber, IReadOnlyList<DeductStockItemRequest> items, CancellationToken ct = default);
    Task<Result<IReadOnlyList<InventoryBatchDto>>> ReceiveStockAsync(ReceiveStockRequest request, CancellationToken ct = default);
    Task<Result<PagedResponse<StockMovementDto>>> GetMovementsAsync(Guid? productId, int page, int pageSize, CancellationToken ct = default);
}

public sealed class AddInventoryBatchValidator : AbstractValidator<AddInventoryBatchRequest>
{
    public AddInventoryBatchValidator()
    {
        RuleFor(x => x.ProductId).NotEmpty();
        RuleFor(x => x.ProductName).NotEmpty().MaximumLength(200);
        RuleFor(x => x.BatchNumber).NotEmpty().MaximumLength(64);
        RuleFor(x => x.Quantity).GreaterThan(0);
        RuleFor(x => x.UnitCost).GreaterThanOrEqualTo(0);
    }
}

public sealed class AdjustStockValidator : AbstractValidator<AdjustStockRequest>
{
    public AdjustStockValidator()
    {
        RuleFor(x => x.BatchId).NotEmpty();
        RuleFor(x => x.QuantityDelta).NotEqual(0);
        RuleFor(x => x.Reason).NotEmpty().MaximumLength(240);
    }
}

public sealed class DeductStockBatchValidator : AbstractValidator<DeductStockBatchRequest>
{
    public DeductStockBatchValidator()
    {
        RuleFor(x => x.ReferenceNumber).NotEmpty();
        RuleFor(x => x.Items).NotEmpty();
        RuleForEach(x => x.Items).ChildRules(item =>
        {
            item.RuleFor(i => i.ProductId).NotEmpty();
            item.RuleFor(i => i.Quantity).GreaterThan(0);
        });
    }
}

public static class DependencyInjection
{
    public static IServiceCollection AddInventoryManagementApplication(this IServiceCollection services)
    {
        services.AddValidatorsFromAssembly(typeof(DependencyInjection).Assembly);
        return services;
    }
}
