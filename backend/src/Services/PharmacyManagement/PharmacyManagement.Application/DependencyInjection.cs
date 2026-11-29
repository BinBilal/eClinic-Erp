using eClinic.PharmacyManagement.Contracts;
using eClinic.SharedKernel.Results;
using FluentValidation;
using Microsoft.Extensions.DependencyInjection;

namespace eClinic.PharmacyManagement.Application;

public interface IPharmacyManagementService
{
    Task<Result<PharmacyProfileDto>> GetOrCreateProfileAsync(CancellationToken ct = default);
    Task<Result<PharmacyProfileDto>> UpdateProfileAsync(UpsertPharmacyProfileRequest request, CancellationToken ct = default);
    Task<Result<IReadOnlyList<PharmacyBranchDto>>> GetBranchesAsync(CancellationToken ct = default);
    Task<Result<PharmacyBranchDto>> CreateBranchAsync(CreatePharmacyBranchRequest request, CancellationToken ct = default);
    Task<Result<PharmacyBranchDto>> UpdateBranchAsync(Guid branchId, UpdatePharmacyBranchRequest request, CancellationToken ct = default);
    Task<Result> DeleteBranchAsync(Guid branchId, CancellationToken ct = default);
}

public sealed class UpsertPharmacyProfileValidator : AbstractValidator<UpsertPharmacyProfileRequest>
{
    public UpsertPharmacyProfileValidator()
    {
        RuleFor(x => x.PharmacyName).NotEmpty().MaximumLength(180);
        RuleFor(x => x.LicenseNumber).NotEmpty().MaximumLength(80);
        RuleFor(x => x.PharmacistInCharge).NotEmpty().MaximumLength(140);
        RuleFor(x => x.LowStockThreshold).InclusiveBetween(1, 5000);
        RuleFor(x => x.ExpiryAlertDays).InclusiveBetween(7, 365);
    }
}

public sealed class CreatePharmacyBranchValidator : AbstractValidator<CreatePharmacyBranchRequest>
{
    public CreatePharmacyBranchValidator()
    {
        RuleFor(x => x.BranchCode).NotEmpty().MaximumLength(32);
        RuleFor(x => x.BranchName).NotEmpty().MaximumLength(150);
        RuleFor(x => x.City).NotEmpty().MaximumLength(100);
    }
}

public static class DependencyInjection
{
    public static IServiceCollection AddPharmacyManagementApplication(this IServiceCollection services)
    {
        services.AddValidatorsFromAssembly(typeof(DependencyInjection).Assembly);
        return services;
    }
}
