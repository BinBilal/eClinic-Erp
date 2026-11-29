using eClinic.SharedContracts.Tenancy;
using eClinic.SharedKernel.Results;
using eClinic.TenantManagement.Contracts;
using FluentValidation;
using Microsoft.Extensions.DependencyInjection;

namespace eClinic.TenantManagement.Application;

public interface ITenantService
{
    Task<Result<IReadOnlyList<TenantResponse>>> GetAllAsync(TenantType? typeFilter, CancellationToken ct = default);
    Task<Result<TenantResponse>> GetByIdAsync(Guid tenantId, CancellationToken ct = default);
    Task<Result<TenantResponse>> CreateAsync(CreateTenantRequest request, CancellationToken ct = default);
    Task<Result<TenantResponse>> UpdateAsync(Guid tenantId, UpdateTenantRequest request, CancellationToken ct = default);
    Task<Result<TenantResponse>> SetStatusAsync(Guid tenantId, TenantStatus status, CancellationToken ct = default);
    Task<Result> AddMembershipAsync(Guid tenantId, AddTenantMemberRequest request, CancellationToken ct = default);
    Task<Result<TenantMembershipValidationResponse>> ValidateUserMembershipAsync(Guid tenantId, Guid userId, CancellationToken ct = default);
}

public sealed class CreateTenantRequestValidator : AbstractValidator<CreateTenantRequest>
{
    public CreateTenantRequestValidator()
    {
        RuleFor(x => x.BusinessName).NotEmpty().MinimumLength(3).MaximumLength(180);
        RuleFor(x => x.BusinessType).Must(t => t == TenantType.Pharmacy || t == TenantType.Pharmaceutical)
            .WithMessage("BusinessType must be Pharmacy or Pharmaceutical.");
        RuleFor(x => x.OwnerName).NotEmpty().MaximumLength(140);
        RuleFor(x => x.ContactEmail).NotEmpty().EmailAddress();
        RuleFor(x => x.ContactPhone).NotEmpty().MaximumLength(40);
        RuleFor(x => x.City).NotEmpty().MaximumLength(100);
        RuleFor(x => x.RegistrationNumber).NotEmpty().MaximumLength(80);
        RuleFor(x => x.LicenseNumber).NotEmpty().MaximumLength(80);
    }
}

public static class DependencyInjection
{
    public static IServiceCollection AddTenantManagementApplication(this IServiceCollection services)
    {
        services.AddValidatorsFromAssembly(typeof(DependencyInjection).Assembly);
        return services;
    }
}
