using eClinic.PharmaceuticalManagement.Contracts;
using eClinic.SharedKernel.Results;
using FluentValidation;
using Microsoft.Extensions.DependencyInjection;

namespace eClinic.PharmaceuticalManagement.Application;

public interface IPharmaceuticalManagementService
{
    Task<Result<PharmaceuticalProfileDto>> GetOrCreateProfileAsync(CancellationToken ct = default);
    Task<Result<PharmaceuticalProfileDto>> UpdateProfileAsync(UpsertPharmaceuticalProfileRequest request, CancellationToken ct = default);
    Task<Result<IReadOnlyList<WarehouseZoneDto>>> GetZonesAsync(CancellationToken ct = default);
    Task<Result<WarehouseZoneDto>> CreateZoneAsync(CreateWarehouseZoneRequest request, CancellationToken ct = default);
    Task<Result<WarehouseZoneDto>> UpdateZoneAsync(Guid zoneId, UpdateWarehouseZoneRequest request, CancellationToken ct = default);
    Task<Result> DeleteZoneAsync(Guid zoneId, CancellationToken ct = default);
}

public sealed class UpsertPharmaceuticalProfileValidator : AbstractValidator<UpsertPharmaceuticalProfileRequest>
{
    public UpsertPharmaceuticalProfileValidator()
    {
        RuleFor(x => x.CompanyName).NotEmpty().MaximumLength(180);
        RuleFor(x => x.WholesaleLicenseNumber).NotEmpty().MaximumLength(80);
        RuleFor(x => x.OperationsManager).NotEmpty().MaximumLength(140);
        RuleFor(x => x.DefaultCreditLimit).GreaterThanOrEqualTo(0);
        RuleFor(x => x.LowStockThreshold).InclusiveBetween(1, 50000);
        RuleFor(x => x.ExpiryAlertDays).InclusiveBetween(7, 365);
    }
}

public sealed class CreateWarehouseZoneValidator : AbstractValidator<CreateWarehouseZoneRequest>
{
    public CreateWarehouseZoneValidator()
    {
        RuleFor(x => x.ZoneCode).NotEmpty().MaximumLength(32);
        RuleFor(x => x.ZoneName).NotEmpty().MaximumLength(150);
        RuleFor(x => x.CapacityUnits).GreaterThan(0);
    }
}

public static class DependencyInjection
{
    public static IServiceCollection AddPharmaceuticalManagementApplication(this IServiceCollection services)
    {
        services.AddValidatorsFromAssembly(typeof(DependencyInjection).Assembly);
        return services;
    }
}
