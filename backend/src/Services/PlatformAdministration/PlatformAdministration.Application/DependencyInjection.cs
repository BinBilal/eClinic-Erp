using eClinic.PlatformAdministration.Contracts;
using eClinic.SharedContracts.Tenancy;
using eClinic.SharedKernel.Results;
using FluentValidation;
using Microsoft.Extensions.DependencyInjection;

namespace eClinic.PlatformAdministration.Application;

public interface IPlatformApplicationService
{
    Task<Result<BusinessApplicationDto>> SubmitAsync(SubmitBusinessApplicationRequest request, CancellationToken ct = default);
    Task<Result<PublicApplicationStatusDto>> GetPublicStatusAsync(string referenceNumber, CancellationToken ct = default);
    Task<Result<PagedResponse<BusinessApplicationDto>>> ListAsync(string? status, TenantType? businessType, string? search, int page, int pageSize, CancellationToken ct = default);
    Task<Result<BusinessApplicationDto>> GetByIdAsync(Guid id, CancellationToken ct = default);
    Task<Result<BusinessApplicationDto>> MarkUnderReviewAsync(Guid id, Guid reviewerUserId, CancellationToken ct = default);
    Task<Result<ApproveApplicationResultDto>> ApproveAndProvisionAsync(Guid id, Guid reviewerUserId, CancellationToken ct = default);
    Task<Result<BusinessApplicationDto>> RejectAsync(Guid id, RejectApplicationRequest request, Guid reviewerUserId, CancellationToken ct = default);
    Task<Result<PlatformSettingsDto>> GetSettingsAsync(CancellationToken ct = default);
    Task<Result<PlatformSettingsDto>> UpdateSettingsAsync(UpdatePlatformSettingsRequest request, CancellationToken ct = default);
    Task<Result<PlatformDashboardDto>> GetDashboardAsync(CancellationToken ct = default);
}

public interface ITenantProvisioningClient
{
    Task<Result<(Guid TenantId, string TenantCode)>> CreateTenantAsync(
        string businessName,
        TenantType businessType,
        string ownerName,
        string contactEmail,
        string contactPhone,
        string city,
        string address,
        string registrationNumber,
        string licenseNumber,
        CancellationToken ct = default);

    Task<Result> RegisterMembershipAsync(
        Guid tenantId,
        Guid userId,
        string email,
        string roleName,
        CancellationToken ct = default);

    Task<Result<(int ActivePharmacies, int ActivePharmaceuticals, int SuspendedTenants)>> GetTenantCountsAsync(
        CancellationToken ct = default);
}

public interface IIdentityProvisioningClient
{
    Task<Result<Guid>> CreateTenantAdminAsync(
        string email,
        string fullName,
        string temporaryPassword,
        Guid tenantId,
        TenantType tenantType,
        string roleName,
        bool mustChangePassword,
        CancellationToken ct = default);
}

public sealed class SubmitBusinessApplicationValidator : AbstractValidator<SubmitBusinessApplicationRequest>
{
    public SubmitBusinessApplicationValidator()
    {
        RuleFor(x => x.BusinessName).NotEmpty().MaximumLength(180);
        RuleFor(x => x.BusinessType).Must(t => t == TenantType.Pharmacy || t == TenantType.Pharmaceutical)
            .WithMessage("BusinessType must be Pharmacy or Pharmaceutical.");
        RuleFor(x => x.OwnerName).NotEmpty().MaximumLength(140);
        RuleFor(x => x.Email).NotEmpty().EmailAddress().MaximumLength(200);
        RuleFor(x => x.Phone).NotEmpty().MaximumLength(40);
        RuleFor(x => x.City).NotEmpty().MaximumLength(100);
        RuleFor(x => x.Address).NotEmpty().MaximumLength(260);
        RuleFor(x => x.RegistrationNumber).NotEmpty().MaximumLength(80);
        RuleFor(x => x.LicenseNumber).NotEmpty().MaximumLength(80);
    }
}

public sealed class RejectApplicationValidator : AbstractValidator<RejectApplicationRequest>
{
    public RejectApplicationValidator()
    {
        RuleFor(x => x.Reason).NotEmpty().MinimumLength(5).MaximumLength(500);
    }
}

public static class DependencyInjection
{
    public static IServiceCollection AddPlatformAdministrationApplication(this IServiceCollection services)
    {
        services.AddValidatorsFromAssembly(typeof(DependencyInjection).Assembly);
        return services;
    }
}
