using eClinic.CustomerManagement.Contracts;
using eClinic.SharedContracts.Tenancy;
using eClinic.SharedKernel.Results;
using FluentValidation;
using Microsoft.Extensions.DependencyInjection;

namespace eClinic.CustomerManagement.Application;

public interface ICustomerService
{
    Task<Result<PagedResponse<CustomerDto>>> GetCustomersAsync(string? search, string? customerType, int page, int pageSize, CancellationToken ct = default);
    Task<Result<CustomerDto>> GetByIdAsync(Guid id, CancellationToken ct = default);
    Task<Result<CustomerDto>> CreateAsync(CreateCustomerRequest request, CancellationToken ct = default);
    Task<Result<CustomerDto>> UpdateAsync(Guid id, UpdateCustomerRequest request, CancellationToken ct = default);
    Task<Result> DeleteAsync(Guid id, CancellationToken ct = default);
    Task<Result<IReadOnlyList<CustomerTransactionDto>>> GetTransactionsAsync(Guid customerId, CancellationToken ct = default);
    Task<Result> RecordSaleImpactAsync(RecordCustomerSaleRequest request, CancellationToken ct = default);
    Task<Result<CustomerDto>> RecordPaymentAsync(Guid customerId, RecordCustomerPaymentRequest request, CancellationToken ct = default);
}

public sealed class CreateCustomerValidator : AbstractValidator<CreateCustomerRequest>
{
    public CreateCustomerValidator()
    {
        RuleFor(x => x.FullName).NotEmpty().MaximumLength(180);
        RuleFor(x => x.CustomerType).NotEmpty().MaximumLength(60);
        RuleFor(x => x.Phone).NotEmpty().MaximumLength(40);
    }
}

public static class DependencyInjection
{
    public static IServiceCollection AddCustomerManagementApplication(this IServiceCollection services)
    {
        services.AddValidatorsFromAssembly(typeof(DependencyInjection).Assembly);
        return services;
    }
}
