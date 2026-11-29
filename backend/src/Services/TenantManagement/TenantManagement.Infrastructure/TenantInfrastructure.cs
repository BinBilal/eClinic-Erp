using eClinic.Common;
using eClinic.SharedContracts.Tenancy;
using eClinic.SharedKernel.Results;
using eClinic.TenantManagement.Application;
using eClinic.TenantManagement.Contracts;
using eClinic.TenantManagement.Domain.Entities;
using eClinic.TenantManagement.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;

namespace eClinic.TenantManagement.Infrastructure;

public sealed class TenantService(TenantDbContext db) : ITenantService
{
    public async Task<Result<IReadOnlyList<TenantResponse>>> GetAllAsync(
        TenantType? typeFilter,
        CancellationToken ct = default)
    {
        var query = db.Tenants
            .Include(t => t.Configuration)
            .AsNoTracking();

        if (typeFilter.HasValue)
            query = query.Where(t => t.BusinessType == typeFilter.Value);

        var items = await query.OrderBy(t => t.BusinessName).ToListAsync(ct);
        return Result.Success<IReadOnlyList<TenantResponse>>(items.Select(Map).ToList());
    }

    public async Task<Result<TenantResponse>> GetByIdAsync(Guid tenantId, CancellationToken ct = default)
    {
        var tenant = await db.Tenants
            .Include(t => t.Configuration)
            .AsNoTracking()
            .FirstOrDefaultAsync(t => t.Id == tenantId, ct);

        return tenant is null
            ? Result.Failure<TenantResponse>(Error.NotFound("tenant.not_found", "Tenant not found."))
            : Result.Success(Map(tenant));
    }

    public async Task<Result<TenantResponse>> CreateAsync(CreateTenantRequest request, CancellationToken ct = default)
    {
        var baseSlug = SlugGenerator.ToSlug(request.BusinessName);
        if (await db.Tenants.AnyAsync(t => t.Slug == baseSlug, ct))
            baseSlug = $"{baseSlug}-{Guid.NewGuid().ToString("N")[..5]}";

        var prefix = request.BusinessType == TenantType.Pharmacy ? "PHM" : "PHL";
        var code = $"{prefix}-{DateTime.UtcNow:yyyy}-{Random.Shared.Next(100, 999)}";

        var tenant = new Tenant
        {
            Code = code,
            BusinessName = request.BusinessName.Trim(),
            Slug = baseSlug,
            BusinessType = request.BusinessType,
            Status = TenantStatus.Active,
            OwnerName = request.OwnerName.Trim(),
            ContactEmail = request.ContactEmail.Trim().ToLowerInvariant(),
            ContactPhone = request.ContactPhone.Trim(),
            City = request.City.Trim(),
            Address = request.Address.Trim(),
            RegistrationNumber = request.RegistrationNumber.Trim(),
            LicenseNumber = request.LicenseNumber.Trim(),
            Configuration = new TenantConfiguration
            {
                ExpiryAlertDays = 60,
                LowStockThresholdDefault = request.BusinessType == TenantType.Pharmacy ? 15 : 40,
                CurrencyCode = "USD"
            }
        };

        db.Tenants.Add(tenant);
        await db.SaveChangesAsync(ct);

        return Result.Success(Map(tenant));
    }

    public async Task<Result<TenantResponse>> UpdateAsync(
        Guid tenantId,
        UpdateTenantRequest request,
        CancellationToken ct = default)
    {
        var tenant = await db.Tenants
            .Include(t => t.Configuration)
            .FirstOrDefaultAsync(t => t.Id == tenantId, ct);

        if (tenant is null)
            return Result.Failure<TenantResponse>(Error.NotFound("tenant.not_found", "Tenant not found."));

        tenant.BusinessName = request.BusinessName.Trim();
        tenant.OwnerName = request.OwnerName.Trim();
        tenant.ContactPhone = request.ContactPhone.Trim();
        tenant.City = request.City.Trim();
        tenant.Address = request.Address.Trim();
        tenant.UpdatedAtUtc = DateTime.UtcNow;

        tenant.Configuration.ExpiryAlertDays = request.ExpiryAlertDays;
        tenant.Configuration.LowStockThresholdDefault = request.LowStockThresholdDefault;

        await db.SaveChangesAsync(ct);
        return Result.Success(Map(tenant));
    }

    public async Task<Result<TenantResponse>> SetStatusAsync(
        Guid tenantId,
        TenantStatus status,
        CancellationToken ct = default)
    {
        var tenant = await db.Tenants
            .Include(t => t.Configuration)
            .FirstOrDefaultAsync(t => t.Id == tenantId, ct);

        if (tenant is null)
            return Result.Failure<TenantResponse>(Error.NotFound("tenant.not_found", "Tenant not found."));

        tenant.Status = status;
        tenant.UpdatedAtUtc = DateTime.UtcNow;
        await db.SaveChangesAsync(ct);

        return Result.Success(Map(tenant));
    }

    public async Task<Result> AddMembershipAsync(
        Guid tenantId,
        AddTenantMemberRequest request,
        CancellationToken ct = default)
    {
        var exists = await db.Tenants.AnyAsync(t => t.Id == tenantId, ct);
        if (!exists)
            return Result.Failure(Error.NotFound("tenant.not_found", "Tenant not found."));

        var duplicate = await db.TenantMemberships
            .FirstOrDefaultAsync(m => m.TenantId == tenantId && m.UserId == request.UserId, ct);

        if (duplicate is not null)
        {
            duplicate.IsActive = true;
            duplicate.RoleName = request.RoleName;
            duplicate.IsPrimaryAdmin = request.IsPrimaryAdmin;
        }
        else
        {
            db.TenantMemberships.Add(new TenantMembership
            {
                TenantId = tenantId,
                UserId = request.UserId,
                Email = request.Email.Trim().ToLowerInvariant(),
                RoleName = request.RoleName,
                IsPrimaryAdmin = request.IsPrimaryAdmin,
                IsActive = true
            });
        }

        await db.SaveChangesAsync(ct);
        return Result.Success();
    }

    public async Task<Result<TenantMembershipValidationResponse>> ValidateUserMembershipAsync(
        Guid tenantId,
        Guid userId,
        CancellationToken ct = default)
    {
        var membership = await db.TenantMemberships
            .Include(m => m.Tenant)
            .AsNoTracking()
            .FirstOrDefaultAsync(m => m.TenantId == tenantId && m.UserId == userId, ct);

        if (membership is null || !membership.IsActive || membership.Tenant.Status != TenantStatus.Active)
        {
            return Result.Failure<TenantMembershipValidationResponse>(
                Error.Forbidden("tenant.membership_invalid", "User does not hold an active membership for this tenant."));
        }

        return Result.Success(new TenantMembershipValidationResponse(
            true,
            membership.TenantId,
            membership.Tenant.BusinessType,
            membership.Tenant.Status,
            membership.RoleName));
    }

    private static TenantResponse Map(Tenant t) => new(
        t.Id,
        t.Code,
        t.BusinessName,
        t.Slug,
        t.BusinessType,
        t.Status,
        t.OwnerName,
        t.ContactEmail,
        t.ContactPhone,
        t.City,
        t.Address,
        t.RegistrationNumber,
        t.LicenseNumber,
        t.Configuration.ExpiryAlertDays,
        t.Configuration.LowStockThresholdDefault,
        t.Configuration.CurrencyCode,
        t.CreatedAtUtc);
}

public static class DependencyInjection
{
    public static IServiceCollection AddTenantManagementInfrastructure(
        this IServiceCollection services,
        IConfiguration configuration)
    {
        var connectionString = configuration.GetConnectionString("TenantDb")
            ?? configuration.GetConnectionString("DefaultConnection")
            ?? "Host=localhost;Port=5432;Database=eclinic_erp;Username=postgres;Password=postgres";

        services.AddDbContext<TenantDbContext>(options =>
            options.UseNpgsql(connectionString, npgsql =>
                npgsql.MigrationsHistoryTable("__EFMigrationsHistory", TenantDbContext.SchemaName)));

        services.AddTenantManagementApplication();
        services.AddScoped<ITenantService, TenantService>();

        return services;
    }
}
