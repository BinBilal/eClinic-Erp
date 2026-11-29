using eClinic.PharmaceuticalManagement.Application;
using eClinic.PharmaceuticalManagement.Contracts;
using eClinic.PharmaceuticalManagement.Domain.Entities;
using eClinic.PharmaceuticalManagement.Infrastructure.Persistence;
using eClinic.ServiceDefaults;
using eClinic.SharedKernel.Results;
using eClinic.SharedKernel.Tenancy;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;

namespace eClinic.PharmaceuticalManagement.Infrastructure;

public sealed class PharmaceuticalManagementService(
    PharmaceuticalManagementDbContext db,
    ITenantContext tenantContext) : IPharmaceuticalManagementService
{
    public async Task<Result<PharmaceuticalProfileDto>> GetOrCreateProfileAsync(CancellationToken ct = default)
    {
        var tenantId = tenantContext.EnsureTenantId();
        var profile = await db.PharmaceuticalProfiles.FirstOrDefaultAsync(ct);
        if (profile is null)
        {
            profile = new PharmaceuticalProfile
            {
                TenantId = tenantId,
                CompanyName = "Pharmaceutical Supply Profile",
                WholesaleLicenseNumber = "PENDING-WHS",
                OperationsManager = "Operations Lead"
            };
            db.PharmaceuticalProfiles.Add(profile);
            await db.SaveChangesAsync(ct);
        }

        return Result.Success(Map(profile));
    }

    public async Task<Result<PharmaceuticalProfileDto>> UpdateProfileAsync(
        UpsertPharmaceuticalProfileRequest request,
        CancellationToken ct = default)
    {
        var tenantId = tenantContext.EnsureTenantId();
        var profile = await db.PharmaceuticalProfiles.FirstOrDefaultAsync(ct);
        if (profile is null)
        {
            profile = new PharmaceuticalProfile { TenantId = tenantId };
            db.PharmaceuticalProfiles.Add(profile);
        }

        profile.CompanyName = request.CompanyName.Trim();
        profile.WholesaleLicenseNumber = request.WholesaleLicenseNumber.Trim();
        profile.OperationsManager = request.OperationsManager.Trim();
        profile.Phone = request.Phone.Trim();
        profile.City = request.City.Trim();
        profile.Address = request.Address.Trim();
        profile.DefaultCreditLimit = request.DefaultCreditLimit;
        profile.LowStockThreshold = request.LowStockThreshold;
        profile.ExpiryAlertDays = request.ExpiryAlertDays;
        profile.UpdatedAtUtc = DateTime.UtcNow;

        await db.SaveChangesAsync(ct);
        return Result.Success(Map(profile));
    }

    public async Task<Result<IReadOnlyList<WarehouseZoneDto>>> GetZonesAsync(CancellationToken ct = default)
    {
        tenantContext.EnsureTenantId();
        var items = await db.WarehouseZones.AsNoTracking()
            .OrderBy(z => z.ZoneCode)
            .ToListAsync(ct);

        return Result.Success<IReadOnlyList<WarehouseZoneDto>>(items.Select(MapZone).ToList());
    }

    public async Task<Result<WarehouseZoneDto>> CreateZoneAsync(
        CreateWarehouseZoneRequest request,
        CancellationToken ct = default)
    {
        var tenantId = tenantContext.EnsureTenantId();
        var code = request.ZoneCode.Trim().ToUpperInvariant();
        if (await db.WarehouseZones.AnyAsync(z => z.ZoneCode == code, ct))
            return Result.Failure<WarehouseZoneDto>(Error.Conflict("pharmaceutical.zone_exists", "Warehouse zone code already exists."));

        var zone = new WarehouseZone
        {
            TenantId = tenantId,
            ZoneCode = code,
            ZoneName = request.ZoneName.Trim(),
            IsColdChain = request.IsColdChain,
            TemperatureRange = string.IsNullOrWhiteSpace(request.TemperatureRange) ? "15°C - 25°C" : request.TemperatureRange.Trim(),
            CapacityUnits = request.CapacityUnits,
            IsActive = true
        };

        db.WarehouseZones.Add(zone);
        await db.SaveChangesAsync(ct);
        return Result.Success(MapZone(zone));
    }

    public async Task<Result<WarehouseZoneDto>> UpdateZoneAsync(
        Guid zoneId,
        UpdateWarehouseZoneRequest request,
        CancellationToken ct = default)
    {
        tenantContext.EnsureTenantId();
        var zone = await db.WarehouseZones.FirstOrDefaultAsync(z => z.Id == zoneId, ct);
        if (zone is null)
            return Result.Failure<WarehouseZoneDto>(Error.NotFound("pharmaceutical.zone_not_found", "Warehouse zone not found."));

        zone.ZoneName = request.ZoneName.Trim();
        zone.IsColdChain = request.IsColdChain;
        zone.TemperatureRange = request.TemperatureRange.Trim();
        zone.CapacityUnits = request.CapacityUnits;
        zone.IsActive = request.IsActive;
        zone.UpdatedAtUtc = DateTime.UtcNow;

        await db.SaveChangesAsync(ct);
        return Result.Success(MapZone(zone));
    }

    public async Task<Result> DeleteZoneAsync(Guid zoneId, CancellationToken ct = default)
    {
        tenantContext.EnsureTenantId();
        var zone = await db.WarehouseZones.FirstOrDefaultAsync(z => z.Id == zoneId, ct);
        if (zone is null)
            return Result.Failure(Error.NotFound("pharmaceutical.zone_not_found", "Warehouse zone not found."));

        zone.IsDeleted = true;
        zone.DeletedAtUtc = DateTime.UtcNow;
        await db.SaveChangesAsync(ct);
        return Result.Success();
    }

    private static PharmaceuticalProfileDto Map(PharmaceuticalProfile p) => new(
        p.Id, p.TenantId, p.CompanyName, p.WholesaleLicenseNumber, p.OperationsManager,
        p.Phone, p.City, p.Address, p.DefaultCreditLimit, p.LowStockThreshold, p.ExpiryAlertDays);

    private static WarehouseZoneDto MapZone(WarehouseZone z) => new(
        z.Id, z.TenantId, z.ZoneCode, z.ZoneName, z.IsColdChain, z.TemperatureRange, z.CapacityUnits, z.IsActive);
}

public static class DependencyInjection
{
    public static IServiceCollection AddPharmaceuticalManagementInfrastructure(
        this IServiceCollection services,
        IConfiguration configuration)
    {
        var connectionString = configuration.GetConnectionString("PharmaceuticalManagementDb")
            ?? configuration.GetConnectionString("DefaultConnection")
            ?? "Host=localhost;Port=5432;Database=eclinic_erp;Username=postgres;Password=postgres";

        services.AddDbContext<PharmaceuticalManagementDbContext>(options =>
            options.UseNpgsql(connectionString, npgsql =>
                npgsql.MigrationsHistoryTable("__EFMigrationsHistory", PharmaceuticalManagementDbContext.SchemaName)));

        services.AddEClinicInternalClients(configuration);
        services.AddScoped<IPharmaceuticalManagementService, PharmaceuticalManagementService>();
        services.AddPharmaceuticalManagementApplication();
        return services;
    }
}
