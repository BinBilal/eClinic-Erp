using eClinic.FinanceManagement.Contracts;
using eClinic.SharedContracts.Tenancy;
using eClinic.SharedKernel.Results;
using FluentValidation;
using Microsoft.Extensions.DependencyInjection;

namespace eClinic.FinanceManagement.Application;

public interface IFinanceService
{
    Task<Result<FinanceOverviewDto>> GetOverviewAsync(string period, CancellationToken ct = default);
    Task<Result<PagedResponse<ExpenseDto>>> GetExpensesAsync(string? category, string? search, int page, int pageSize, CancellationToken ct = default);
    Task<Result<ExpenseDto>> CreateExpenseAsync(CreateExpenseRequest request, CancellationToken ct = default);
    Task<Result> DeleteExpenseAsync(Guid id, CancellationToken ct = default);
    Task<Result<PagedResponse<LedgerEntryDto>>> GetLedgerAsync(string? entryType, int page, int pageSize, CancellationToken ct = default);
    Task<Result<LedgerEntryDto>> RecordPaymentAsync(RecordPaymentRequest request, CancellationToken ct = default);
    Task<Result> RecordSaleAsync(InternalSaleFinanceRequest request, CancellationToken ct = default);
    Task<Result> RecordPurchaseAsync(InternalPurchaseFinanceRequest request, CancellationToken ct = default);
}

public sealed class CreateExpenseValidator : AbstractValidator<CreateExpenseRequest>
{
    public CreateExpenseValidator()
    {
        RuleFor(x => x.Category).NotEmpty().MaximumLength(80);
        RuleFor(x => x.Description).NotEmpty().MaximumLength(240);
        RuleFor(x => x.Amount).GreaterThan(0);
        RuleFor(x => x.PaymentMethod).NotEmpty().MaximumLength(40);
    }
}

public sealed class RecordPaymentValidator : AbstractValidator<RecordPaymentRequest>
{
    public RecordPaymentValidator()
    {
        RuleFor(x => x.Counterparty).NotEmpty().MaximumLength(180);
        RuleFor(x => x.Amount).GreaterThan(0);
        RuleFor(x => x.ReferenceNumber).NotEmpty().MaximumLength(80);
    }
}

public static class DependencyInjection
{
    public static IServiceCollection AddFinanceManagementApplication(this IServiceCollection services)
    {
        services.AddValidatorsFromAssembly(typeof(DependencyInjection).Assembly);
        return services;
    }
}
