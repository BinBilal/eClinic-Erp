using eClinic.Common;
using eClinic.SharedContracts.Authorization;
using eClinic.SharedContracts.Tenancy;
using eClinic.TenantManagement.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;

namespace eClinic.TenantManagement.Infrastructure.Persistence;

public sealed class InitialTenantSeedOptions
{
    public Guid? TenantId { get; set; }
    public string? Code { get; set; }
    public string BusinessName { get; set; } = string.Empty;
    public string BusinessType { get; set; } = string.Empty;
    public string OwnerName { get; set; } = string.Empty;
    public string ContactEmail { get; set; } = string.Empty;
    public string ContactPhone { get; set; } = string.Empty;
    public string City { get; set; } = string.Empty;
    public string Address { get; set; } = string.Empty;
    public string RegistrationNumber { get; set; } = string.Empty;
    public string LicenseNumber { get; set; } = string.Empty;
    public int? LowStockThresholdDefault { get; set; }
    public int ExpiryAlertDays { get; set; } = 60;
    public string CurrencyCode { get; set; } = "USD";
    public Guid? AdminUserId { get; set; }
    public string? AdminEmail { get; set; }
}

public static class TenantSeeder
{
    private static readonly string[] BlockedDemoOrPlaceholderMarkers =
    [
        "REPLACE_WITH_",
        "CHANGE_ME",
        "example.com",
        "Al-Shifa",
        "Benaadir",
        "alshifapharma.so",
        "benaadirpharma.so",
        "garowecentral.so"
    ];

    /// <summary>
    /// Ensures TenantManagement migrations are applied. Does NOT seed demo tenants.
    /// </summary>
    public static async Task SeedAsync(IServiceProvider serviceProvider)
    {
        using var scope = serviceProvider.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<TenantDbContext>();
        await db.Database.MigrateAsync();
    }

    /// <summary>
    /// Idempotently creates initial real tenants and primary admin memberships exclusively from configuration.
    /// </summary>
    public static async Task ProvisionInitialTenantsFromConfigAsync(
        IServiceProvider serviceProvider,
        IConfiguration configuration,
        ILogger? logger = null)
    {
        using var scope = serviceProvider.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<TenantDbContext>();
        var resolvedLogger = logger ?? scope.ServiceProvider.GetService<ILoggerFactory>()?.CreateLogger("TenantProvisioner");

        await db.Database.MigrateAsync();

        var specs = LoadTenantSpecs(configuration);
        if (specs.Count == 0)
        {
            resolvedLogger?.LogWarning(
                "No InitialProvisioning tenant entries configured; skipping tenant creation.");
            return;
        }

        foreach (var spec in specs)
        {
            if (IsMissingOrPlaceholder(spec.BusinessName)
                || IsMissingOrPlaceholder(spec.OwnerName)
                || IsMissingOrPlaceholder(spec.ContactEmail)
                || IsMissingOrPlaceholder(spec.ContactPhone))
            {
                resolvedLogger?.LogWarning(
                    "Skipping initial provisioning for {BusinessType} tenant: missing or placeholder real profile fields.",
                    spec.BusinessType);
                continue;
            }

            if (!Enum.TryParse<TenantType>(spec.BusinessType, ignoreCase: true, out var businessType)
                || businessType == TenantType.Platform)
            {
                throw new InvalidOperationException($"Invalid BusinessType '{spec.BusinessType}' for tenant '{spec.BusinessName}'.");
            }

            var normalizedEmail = spec.ContactEmail.Trim().ToLowerInvariant();
            var slug = SlugGenerator.ToSlug(spec.BusinessName);

            var existing = await db.Tenants
                .Include(t => t.Configuration)
                .FirstOrDefaultAsync(t =>
                    (spec.TenantId.HasValue && t.Id == spec.TenantId.Value)
                    || t.Slug == slug
                    || t.ContactEmail == normalizedEmail);

            Tenant tenant;
            if (existing is not null)
            {
                tenant = existing;
                resolvedLogger?.LogInformation(
                    "Tenant {BusinessName} already exists (TenantId={TenantId}, Code={Code}); preserving record.",
                    tenant.BusinessName,
                    tenant.Id,
                    tenant.Code);
            }
            else
            {
                var tenantId = spec.TenantId.HasValue && spec.TenantId.Value != Guid.Empty
                    ? spec.TenantId.Value
                    : Guid.NewGuid();

                var prefix = businessType == TenantType.Pharmacy ? "PHM" : "PHL";
                var code = !IsMissingOrPlaceholder(spec.Code)
                    ? spec.Code!.Trim()
                    : $"{prefix}-{DateTime.UtcNow:yyyy}-{Random.Shared.Next(100, 999)}";

                var defaultThreshold = spec.LowStockThresholdDefault
                    ?? (businessType == TenantType.Pharmacy ? 15 : 40);

                tenant = new Tenant
                {
                    Id = tenantId,
                    Code = code,
                    BusinessName = spec.BusinessName.Trim(),
                    Slug = slug,
                    BusinessType = businessType,
                    Status = TenantStatus.Active,
                    OwnerName = spec.OwnerName.Trim(),
                    ContactEmail = normalizedEmail,
                    ContactPhone = spec.ContactPhone.Trim(),
                    City = spec.City.Trim(),
                    Address = spec.Address.Trim(),
                    RegistrationNumber = spec.RegistrationNumber.Trim(),
                    LicenseNumber = spec.LicenseNumber.Trim(),
                    Configuration = new TenantConfiguration
                    {
                        TenantId = tenantId,
                        ExpiryAlertDays = Math.Clamp(spec.ExpiryAlertDays, 7, 365),
                        LowStockThresholdDefault = Math.Clamp(defaultThreshold, 1, 5000),
                        CurrencyCode = string.IsNullOrWhiteSpace(spec.CurrencyCode) ? "USD" : spec.CurrencyCode.Trim().ToUpperInvariant()
                    }
                };

                db.Tenants.Add(tenant);
                await db.SaveChangesAsync();

                resolvedLogger?.LogInformation(
                    "Provisioned real {BusinessType} tenant '{BusinessName}' (TenantId={TenantId}, Code={Code}).",
                    businessType,
                    tenant.BusinessName,
                    tenant.Id,
                    tenant.Code);
            }

            if (spec.AdminUserId.HasValue && spec.AdminUserId.Value != Guid.Empty)
            {
                var adminRole = businessType == TenantType.Pharmacy
                    ? RoleNames.PharmacyAdmin
                    : RoleNames.PharmaceuticalAdmin;

                var memberEmail = !IsMissingOrPlaceholder(spec.AdminEmail)
                    ? spec.AdminEmail!.Trim().ToLowerInvariant()
                    : normalizedEmail;

                var existingMember = await db.TenantMemberships.FirstOrDefaultAsync(
                    m => m.TenantId == tenant.Id && m.UserId == spec.AdminUserId.Value);

                if (existingMember is null)
                {
                    db.TenantMemberships.Add(new TenantMembership
                    {
                        TenantId = tenant.Id,
                        UserId = spec.AdminUserId.Value,
                        Email = memberEmail,
                        RoleName = adminRole,
                        IsPrimaryAdmin = true,
                        IsActive = true
                    });
                    await db.SaveChangesAsync();

                    resolvedLogger?.LogInformation(
                        "Linked primary admin membership (UserId={UserId}, Email={Email}) to TenantId={TenantId}.",
                        spec.AdminUserId.Value,
                        memberEmail,
                        tenant.Id);
                }
            }
        }
    }

    private static List<InitialTenantSeedOptions> LoadTenantSpecs(IConfiguration configuration)
    {
        var specs = new List<InitialTenantSeedOptions>();

        var arraySection = configuration.GetSection("InitialProvisioning:TenantsList");
        foreach (var child in arraySection.GetChildren())
        {
            var item = BindTenantSection(child, child["BusinessType"] ?? string.Empty);
            if (item is not null) specs.Add(item);
        }

        AddNamedTenant(configuration, "InitialProvisioning:Tenants:Pharmacy", nameof(TenantType.Pharmacy), "InitialProvisioning:PharmacyAdmin", specs);
        AddNamedTenant(configuration, "InitialProvisioning:Tenants:Pharmaceutical", nameof(TenantType.Pharmaceutical), "InitialProvisioning:PharmaceuticalAdmin", specs);

        return specs;
    }

    private static void AddNamedTenant(
        IConfiguration configuration,
        string tenantSectionKey,
        string defaultBusinessType,
        string adminSectionKey,
        List<InitialTenantSeedOptions> target)
    {
        var section = configuration.GetSection(tenantSectionKey);
        if (!section.Exists()) return;

        var bound = BindTenantSection(section, defaultBusinessType);
        if (bound is null) return;

        if (!bound.AdminUserId.HasValue && Guid.TryParse(configuration[$"{adminSectionKey}:UserId"], out var adminUserId))
        {
            bound.AdminUserId = adminUserId;
        }
        if (string.IsNullOrWhiteSpace(bound.AdminEmail))
        {
            bound.AdminEmail = configuration[$"{adminSectionKey}:Email"];
        }
        if (!bound.TenantId.HasValue && Guid.TryParse(configuration[$"{adminSectionKey}:TenantId"], out var adminTenantId))
        {
            bound.TenantId = adminTenantId;
        }

        target.Add(bound);
    }

    private static InitialTenantSeedOptions? BindTenantSection(
        IConfigurationSection section,
        string defaultBusinessType)
    {
        var businessName = section["BusinessName"] ?? string.Empty;
        if (string.IsNullOrWhiteSpace(businessName))
            return null;

        return new InitialTenantSeedOptions
        {
            TenantId = Guid.TryParse(section["TenantId"], out var tid) ? tid : null,
            Code = section["Code"],
            BusinessName = businessName,
            BusinessType = string.IsNullOrWhiteSpace(section["BusinessType"]) ? defaultBusinessType : section["BusinessType"]!,
            OwnerName = section["OwnerName"] ?? string.Empty,
            ContactEmail = section["ContactEmail"] ?? string.Empty,
            ContactPhone = section["ContactPhone"] ?? string.Empty,
            City = section["City"] ?? string.Empty,
            Address = section["Address"] ?? string.Empty,
            RegistrationNumber = section["RegistrationNumber"] ?? string.Empty,
            LicenseNumber = section["LicenseNumber"] ?? string.Empty,
            LowStockThresholdDefault = int.TryParse(section["LowStockThresholdDefault"], out var low) ? low : null,
            ExpiryAlertDays = int.TryParse(section["ExpiryAlertDays"], out var exp) ? exp : 60,
            CurrencyCode = string.IsNullOrWhiteSpace(section["CurrencyCode"]) ? "USD" : section["CurrencyCode"]!,
            AdminUserId = Guid.TryParse(section["AdminUserId"], out var uid) ? uid : null,
            AdminEmail = section["AdminEmail"]
        };
    }

    private static bool IsMissingOrPlaceholder(string? value)
    {
        if (string.IsNullOrWhiteSpace(value)) return true;
        var trimmed = value.Trim();
        return BlockedDemoOrPlaceholderMarkers.Any(marker =>
            trimmed.Contains(marker, StringComparison.OrdinalIgnoreCase));
    }
}
