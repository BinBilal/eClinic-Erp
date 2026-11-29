using eClinic.PharmacyManagement.Application;
using eClinic.PharmacyManagement.Contracts;
using eClinic.PharmacyManagement.Domain.Entities;
using eClinic.PharmacyManagement.Infrastructure.Persistence;
using eClinic.ServiceDefaults;
using eClinic.SharedKernel.Results;
using eClinic.SharedKernel.Tenancy;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;

namespace eClinic.PharmacyManagement.Infrastructure;

public sealed class PharmacyManagementService(
    PharmacyManagementDbContext db,
    ITenantContext tenantContext) : IPharmacyManagementService
{
    public async Task<Result<PharmacyProfileDto>> GetOrCreateProfileAsync(CancellationToken ct = default)
    {
        var tenantId = tenantContext.EnsureTenantId();
        var profile = await db.PharmacyProfiles.FirstOrDefaultAsync(ct);
        if (profile is null)
        {
            profile = new PharmacyProfile
            {
                TenantId = tenantId,
                PharmacyName = "Pharmacy Profile",
                LicenseNumber = "PENDING-LIC",
                PharmacistInCharge = "Lead Pharmacist"
            };
            db.PharmacyProfiles.Add(profile);
            await db.SaveChangesAsync(ct);
        }

        return Result.Success(Map(profile));
    }

    public async Task<Result<PharmacyProfileDto>> UpdateProfileAsync(
        UpsertPharmacyProfileRequest request,
        CancellationToken ct = default)
    {
        var tenantId = tenantContext.EnsureTenantId();
        var profile = await db.PharmacyProfiles.FirstOrDefaultAsync(ct);
        if (profile is null)
        {
            profile = new PharmacyProfile { TenantId = tenantId };
            db.PharmacyProfiles.Add(profile);
        }

        profile.PharmacyName = request.PharmacyName.Trim();
        profile.LicenseNumber = request.LicenseNumber.Trim();
        profile.PharmacistInCharge = request.PharmacistInCharge.Trim();
        profile.Phone = request.Phone.Trim();
        profile.City = request.City.Trim();
        profile.Address = request.Address.Trim();
        profile.LaboratoryEnabled = request.LaboratoryEnabled;
        profile.PosReceiptsEnabled = request.PosReceiptsEnabled;
        profile.LowStockThreshold = request.LowStockThreshold;
        profile.ExpiryAlertDays = request.ExpiryAlertDays;
        profile.UpdatedAtUtc = DateTime.UtcNow;

        await db.SaveChangesAsync(ct);
        return Result.Success(Map(profile));
    }

    public async Task<Result<IReadOnlyList<PharmacyBranchDto>>> GetBranchesAsync(CancellationToken ct = default)
    {
        tenantContext.EnsureTenantId();
        var items = await db.PharmacyBranches.AsNoTracking()
            .OrderByDescending(b => b.IsPrimary)
            .ThenBy(b => b.BranchName)
            .ToListAsync(ct);

        return Result.Success<IReadOnlyList<PharmacyBranchDto>>(items.Select(MapBranch).ToList());
    }

    public async Task<Result<PharmacyBranchDto>> CreateBranchAsync(
        CreatePharmacyBranchRequest request,
        CancellationToken ct = default)
    {
        var tenantId = tenantContext.EnsureTenantId();
        var code = request.BranchCode.Trim().ToUpperInvariant();
        if (await db.PharmacyBranches.AnyAsync(b => b.BranchCode == code, ct))
            return Result.Failure<PharmacyBranchDto>(Error.Conflict("pharmacy.branch_code_exists", "Branch code already exists."));

        if (request.IsPrimary)
        {
            var currentPrimaries = await db.PharmacyBranches.Where(b => b.IsPrimary).ToListAsync(ct);
            foreach (var p in currentPrimaries) p.IsPrimary = false;
        }

        var branch = new PharmacyBranch
        {
            TenantId = tenantId,
            BranchCode = code,
            BranchName = request.BranchName.Trim(),
            City = request.City.Trim(),
            Address = request.Address.Trim(),
            Phone = request.Phone.Trim(),
            IsPrimary = request.IsPrimary,
            IsActive = true
        };

        db.PharmacyBranches.Add(branch);
        await db.SaveChangesAsync(ct);
        return Result.Success(MapBranch(branch));
    }

    public async Task<Result<PharmacyBranchDto>> UpdateBranchAsync(
        Guid branchId,
        UpdatePharmacyBranchRequest request,
        CancellationToken ct = default)
    {
        tenantContext.EnsureTenantId();
        var branch = await db.PharmacyBranches.FirstOrDefaultAsync(b => b.Id == branchId, ct);
        if (branch is null)
            return Result.Failure<PharmacyBranchDto>(Error.NotFound("pharmacy.branch_not_found", "Branch not found."));

        if (request.IsPrimary)
        {
            var others = await db.PharmacyBranches.Where(b => b.Id != branchId && b.IsPrimary).ToListAsync(ct);
            foreach (var o in others) o.IsPrimary = false;
        }

        branch.BranchName = request.BranchName.Trim();
        branch.City = request.City.Trim();
        branch.Address = request.Address.Trim();
        branch.Phone = request.Phone.Trim();
        branch.IsPrimary = request.IsPrimary;
        branch.IsActive = request.IsActive;
        branch.UpdatedAtUtc = DateTime.UtcNow;

        await db.SaveChangesAsync(ct);
        return Result.Success(MapBranch(branch));
    }

    public async Task<Result> DeleteBranchAsync(Guid branchId, CancellationToken ct = default)
    {
        tenantContext.EnsureTenantId();
        var branch = await db.PharmacyBranches.FirstOrDefaultAsync(b => b.Id == branchId, ct);
        if (branch is null)
            return Result.Failure(Error.NotFound("pharmacy.branch_not_found", "Branch not found."));

        if (branch.IsPrimary)
            return Result.Failure(Error.Validation("pharmacy.cannot_delete_primary", "Cannot delete primary pharmacy branch."));

        branch.IsDeleted = true;
        branch.DeletedAtUtc = DateTime.UtcNow;
        await db.SaveChangesAsync(ct);
        return Result.Success();
    }

    private static PharmacyProfileDto Map(PharmacyProfile p) => new(
        p.Id, p.TenantId, p.PharmacyName, p.LicenseNumber, p.PharmacistInCharge,
        p.Phone, p.City, p.Address, p.LaboratoryEnabled, p.PosReceiptsEnabled,
        p.LowStockThreshold, p.ExpiryAlertDays);

    private static PharmacyBranchDto MapBranch(PharmacyBranch b) => new(
        b.Id, b.TenantId, b.BranchCode, b.BranchName, b.City, b.Address, b.Phone, b.IsPrimary, b.IsActive);
}

public static class DependencyInjection
{
    public static IServiceCollection AddPharmacyManagementInfrastructure(
        this IServiceCollection services,
        IConfiguration configuration)
    {
        var connectionString = configuration.GetConnectionString("PharmacyManagementDb")
            ?? configuration.GetConnectionString("DefaultConnection")
            ?? "Host=localhost;Port=5432;Database=eclinic_erp;Username=postgres;Password=postgres";

        services.AddDbContext<PharmacyManagementDbContext>(options =>
            options.UseNpgsql(connectionString, npgsql =>
                npgsql.MigrationsHistoryTable("__EFMigrationsHistory", PharmacyManagementDbContext.SchemaName)));

        services.AddEClinicInternalClients(configuration);
        services.AddScoped<IPharmacyManagementService, PharmacyManagementService>();
        services.AddPharmacyManagementApplication();
        return services;
    }
}
