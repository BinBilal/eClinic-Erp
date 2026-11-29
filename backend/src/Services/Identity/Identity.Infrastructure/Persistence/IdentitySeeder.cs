using System.Security.Cryptography;
using System.Text.Json;
using eClinic.Identity.Domain.Entities;
using eClinic.Identity.Domain.Enums;
using eClinic.SharedContracts.Authorization;
using eClinic.SharedContracts.Tenancy;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;

namespace eClinic.Identity.Infrastructure.Persistence;

public sealed class InitialAccountSeedOptions
{
    public Guid? UserId { get; set; }
    public string Email { get; set; } = string.Empty;
    public string FullName { get; set; } = string.Empty;
    public string? TemporaryPassword { get; set; }
    public Guid? TenantId { get; set; }
    public string TenantType { get; set; } = nameof(SharedContracts.Tenancy.TenantType.Platform);
    public string RoleName { get; set; } = RoleNames.SuperAdmin;
    public bool MustChangePassword { get; set; } = true;
}

public static class IdentitySeeder
{
    private static readonly string[] BlockedDemoOrPlaceholderMarkers =
    [
        "REPLACE_WITH_",
        "CHANGE_ME",
        "example.com",
        "superadmin@miahict.so",
        "hassan@alshifapharma.so",
        "ops@benaadirpharma.so",
        "msaeed@garowecentral.so",
        "alshifapharma",
        "benaadirpharma"
    ];

    /// <summary>
    /// Seeds ONLY canonical permissions, system roles, and role-permission mappings.
    /// Does NOT seed any user accounts or credentials.
    /// </summary>
    public static async Task SeedAsync(IServiceProvider serviceProvider) =>
        await SeedReferenceDataAsync(serviceProvider);

    public static async Task SeedReferenceDataAsync(IServiceProvider serviceProvider)
    {
        using var scope = serviceProvider.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<IdentityDbContext>();
        var roleManager = scope.ServiceProvider.GetRequiredService<RoleManager<ApplicationRole>>();

        await db.Database.MigrateAsync();

        foreach (var code in Permissions.All)
        {
            if (!await db.Permissions.AnyAsync(p => p.Code == code))
            {
                var module = code.Split('.')[0];
                db.Permissions.Add(new Permission
                {
                    Code = code,
                    Module = module,
                    Description = $"Permission to {code.Replace('.', ' ')}"
                });
            }
        }
        await db.SaveChangesAsync();

        await EnsureRoleAsync(roleManager, db, RoleNames.SuperAdmin, "MI'AH ICT Solutions Platform Administrator", Permissions.SuperAdminPermissions);
        await EnsureRoleAsync(roleManager, db, RoleNames.PharmacyAdmin, "Pharmacy Tenant Administrator", Permissions.PharmacyAdminPermissions);
        await EnsureRoleAsync(roleManager, db, RoleNames.PharmaceuticalAdmin, "Pharmaceutical Tenant Administrator", Permissions.PharmaceuticalAdminPermissions);
    }

    /// <summary>
    /// Idempotently provisions initial real accounts exclusively from configuration/environment variables.
    /// Never generates or seeds hardcoded demo accounts or plaintext passwords in code/logs.
    /// </summary>
    public static async Task ProvisionInitialAccountsFromConfigAsync(
        IServiceProvider serviceProvider,
        IConfiguration configuration,
        ILogger? logger = null)
    {
        await SeedReferenceDataAsync(serviceProvider);

        using var scope = serviceProvider.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<IdentityDbContext>();
        var userManager = scope.ServiceProvider.GetRequiredService<UserManager<ApplicationUser>>();
        var resolvedLogger = logger ?? scope.ServiceProvider.GetService<ILoggerFactory>()?.CreateLogger("IdentityProvisioner");

        var specs = LoadAccountSpecs(configuration);
        if (specs.Count == 0)
        {
            resolvedLogger?.LogWarning(
                "No InitialProvisioning account entries configured. Reference roles/permissions seeded; skipping user creation.");
            return;
        }

        var provisionedCredentials = new List<object>();

        foreach (var spec in specs)
        {
            if (IsMissingOrPlaceholder(spec.Email) || IsMissingOrPlaceholder(spec.FullName) || !spec.Email.Contains('@'))
            {
                resolvedLogger?.LogWarning(
                    "Skipping initial provisioning for role {RoleName}: missing or placeholder Email/FullName.",
                    spec.RoleName);
                continue;
            }

            if (!Enum.TryParse<TenantType>(spec.TenantType, ignoreCase: true, out var tenantType))
            {
                throw new InvalidOperationException($"Invalid TenantType '{spec.TenantType}' for initial account '{spec.Email}'.");
            }

            if (tenantType != TenantType.Platform && (!spec.TenantId.HasValue || spec.TenantId.Value == Guid.Empty))
            {
                throw new InvalidOperationException(
                    $"Tenant-scoped initial account '{spec.Email}' ({tenantType}) requires a valid non-empty TenantId.");
            }

            if (tenantType == TenantType.Platform && spec.TenantId.HasValue)
            {
                throw new InvalidOperationException(
                    $"Platform SuperAdmin account '{spec.Email}' must not be bound to a TenantId.");
            }

            var normalizedEmail = spec.Email.Trim().ToLowerInvariant();
            var existing = await db.Users.IgnoreQueryFilters()
                .FirstOrDefaultAsync(u => u.NormalizedEmail == normalizedEmail.ToUpperInvariant()
                                       || (spec.UserId.HasValue && u.Id == spec.UserId.Value));

            if (existing is not null)
            {
                if (!await userManager.IsInRoleAsync(existing, spec.RoleName))
                {
                    await userManager.AddToRoleAsync(existing, spec.RoleName);
                }

                resolvedLogger?.LogInformation(
                    "Initial account for {Email} ({RoleName}) already exists with ID {UserId}; preserved existing credentials.",
                    normalizedEmail,
                    spec.RoleName,
                    existing.Id);
                continue;
            }

            var temporaryPassword = !IsMissingOrPlaceholder(spec.TemporaryPassword)
                ? spec.TemporaryPassword!.Trim()
                : GenerateCryptographicTemporaryPassword();

            var user = new ApplicationUser
            {
                Id = spec.UserId.HasValue && spec.UserId.Value != Guid.Empty ? spec.UserId.Value : Guid.NewGuid(),
                UserName = normalizedEmail,
                Email = normalizedEmail,
                EmailConfirmed = true,
                FullName = spec.FullName.Trim(),
                TenantId = tenantType == TenantType.Platform ? null : spec.TenantId,
                TenantType = tenantType,
                IsActive = true,
                MustChangePassword = true // Enforced for initial bootstrap handoff regardless of override
            };

            var createResult = await userManager.CreateAsync(user, temporaryPassword);
            if (!createResult.Succeeded)
            {
                var errors = string.Join("; ", createResult.Errors.Select(e => $"{e.Code}: {e.Description}"));
                throw new InvalidOperationException($"Failed to provision initial user '{normalizedEmail}': {errors}");
            }

            var roleResult = await userManager.AddToRoleAsync(user, spec.RoleName);
            if (!roleResult.Succeeded)
            {
                var errors = string.Join("; ", roleResult.Errors.Select(e => $"{e.Code}: {e.Description}"));
                throw new InvalidOperationException($"Failed to assign role '{spec.RoleName}' to '{normalizedEmail}': {errors}");
            }

            db.SecurityEvents.Add(new SecurityEvent
            {
                UserId = user.Id,
                TenantId = user.TenantId,
                EventType = SecurityEventType.AccountActivated,
                Description = $"Initial real account provisioned for role {spec.RoleName} with mandatory first-login password change.",
                IpAddress = "bootstrap-cli"
            });
            await db.SaveChangesAsync();

            resolvedLogger?.LogInformation(
                "Provisioned real account {Email} (UserId={UserId}, Role={RoleName}, TenantId={TenantId}, MustChangePassword=true).",
                normalizedEmail,
                user.Id,
                spec.RoleName,
                user.TenantId);

            provisionedCredentials.Add(new
            {
                userId = user.Id,
                email = normalizedEmail,
                fullName = user.FullName,
                role = spec.RoleName,
                tenantType = tenantType.ToString(),
                tenantId = user.TenantId,
                temporaryPassword,
                mustChangePassword = true,
                provisionedAtUtc = DateTime.UtcNow
            });
        }

        var outputPath = configuration["InitialProvisioning:OutputCredentialsPath"];
        if (provisionedCredentials.Count > 0 && !string.IsNullOrWhiteSpace(outputPath))
        {
            await WriteSealedCredentialsFileAsync(outputPath.Trim(), provisionedCredentials, resolvedLogger);
        }
    }

    private static List<InitialAccountSeedOptions> LoadAccountSpecs(IConfiguration configuration)
    {
        var specs = new List<InitialAccountSeedOptions>();

        var arraySection = configuration.GetSection("InitialProvisioning:Accounts");
        foreach (var child in arraySection.GetChildren())
        {
            var item = BindAccountSection(child, RoleNames.SuperAdmin, nameof(TenantType.Platform));
            if (item is not null) specs.Add(item);
        }

        AddNamedSpec(configuration, "InitialProvisioning:SuperAdmin", RoleNames.SuperAdmin, nameof(TenantType.Platform), specs);
        AddNamedSpec(configuration, "InitialProvisioning:PharmacyAdmin", RoleNames.PharmacyAdmin, nameof(TenantType.Pharmacy), specs);
        AddNamedSpec(configuration, "InitialProvisioning:PharmaceuticalAdmin", RoleNames.PharmaceuticalAdmin, nameof(TenantType.Pharmaceutical), specs);

        return specs;
    }

    private static void AddNamedSpec(
        IConfiguration configuration,
        string sectionKey,
        string defaultRole,
        string defaultTenantType,
        List<InitialAccountSeedOptions> target)
    {
        var section = configuration.GetSection(sectionKey);
        if (!section.Exists()) return;

        var bound = BindAccountSection(section, defaultRole, defaultTenantType);
        if (bound is not null) target.Add(bound);
    }

    private static InitialAccountSeedOptions? BindAccountSection(
        IConfigurationSection section,
        string defaultRole,
        string defaultTenantType)
    {
        var email = section["Email"] ?? string.Empty;
        var fullName = section["FullName"] ?? string.Empty;
        if (string.IsNullOrWhiteSpace(email) && string.IsNullOrWhiteSpace(fullName))
            return null;

        return new InitialAccountSeedOptions
        {
            UserId = Guid.TryParse(section["UserId"], out var uid) ? uid : null,
            Email = email,
            FullName = fullName,
            TemporaryPassword = section["TemporaryPassword"],
            TenantId = Guid.TryParse(section["TenantId"], out var tid) ? tid : null,
            TenantType = string.IsNullOrWhiteSpace(section["TenantType"]) ? defaultTenantType : section["TenantType"]!,
            RoleName = string.IsNullOrWhiteSpace(section["RoleName"]) ? defaultRole : section["RoleName"]!,
            MustChangePassword = true
        };
    }

    private static bool IsMissingOrPlaceholder(string? value)
    {
        if (string.IsNullOrWhiteSpace(value)) return true;
        var trimmed = value.Trim();
        return BlockedDemoOrPlaceholderMarkers.Any(marker =>
            trimmed.Contains(marker, StringComparison.OrdinalIgnoreCase));
    }

    private static string GenerateCryptographicTemporaryPassword()
    {
        const string upper = "ABCDEFGHJKLMNPQRSTUVWXYZ";
        const string lower = "abcdefghijkmnopqrstuvwxyz";
        const string digits = "23456789";
        const string symbols = "!@#$%^&*";
        const string all = upper + lower + digits + symbols;

        var chars = new char[16];
        chars[0] = upper[RandomNumberGenerator.GetInt32(upper.Length)];
        chars[1] = lower[RandomNumberGenerator.GetInt32(lower.Length)];
        chars[2] = digits[RandomNumberGenerator.GetInt32(digits.Length)];
        chars[3] = symbols[RandomNumberGenerator.GetInt32(symbols.Length)];

        for (var i = 4; i < chars.Length; i++)
        {
            chars[i] = all[RandomNumberGenerator.GetInt32(all.Length)];
        }

        // Fisher-Yates shuffle with CSPRNG
        for (var i = chars.Length - 1; i > 0; i--)
        {
            var j = RandomNumberGenerator.GetInt32(i + 1);
            (chars[i], chars[j]) = (chars[j], chars[i]);
        }

        return new string(chars);
    }

    private static async Task WriteSealedCredentialsFileAsync(
        string outputPath,
        List<object> entries,
        ILogger? logger)
    {
        var fullPath = Path.GetFullPath(outputPath);
        var dir = Path.GetDirectoryName(fullPath);
        if (!string.IsNullOrWhiteSpace(dir))
        {
            Directory.CreateDirectory(dir);
        }

        var json = JsonSerializer.Serialize(new
        {
            warning = "CONFIDENTIAL ONE-TIME BOOTSTRAP HANDOFF. Deliver securely out-of-band, verify password rotation on first login, and shred/delete this file immediately.",
            accounts = entries
        }, new JsonSerializerOptions { WriteIndented = true });

        await File.WriteAllTextAsync(fullPath, json);

        if (!OperatingSystem.IsWindows())
        {
            File.SetUnixFileMode(fullPath, UnixFileMode.UserRead | UnixFileMode.UserWrite);
        }

        logger?.LogInformation(
            "One-time bootstrap handoff file written with owner-only permissions to {OutputPath}. Delete this file after delivering credentials.",
            fullPath);
    }

    private static async Task EnsureRoleAsync(
        RoleManager<ApplicationRole> roleManager,
        IdentityDbContext db,
        string roleName,
        string description,
        IReadOnlyList<string> permissionCodes)
    {
        var role = await roleManager.FindByNameAsync(roleName);
        if (role is null)
        {
            role = new ApplicationRole
            {
                Name = roleName,
                Description = description,
                IsSystemRole = true
            };
            await roleManager.CreateAsync(role);
        }

        var existingCodes = await db.RolePermissions
            .Where(rp => rp.RoleId == role.Id)
            .Select(rp => rp.Permission.Code)
            .ToListAsync();

        var missingPerms = await db.Permissions
            .Where(p => permissionCodes.Contains(p.Code) && !existingCodes.Contains(p.Code))
            .ToListAsync();

        foreach (var perm in missingPerms)
        {
            db.RolePermissions.Add(new RolePermission { RoleId = role.Id, PermissionId = perm.Id });
        }

        await db.SaveChangesAsync();
    }
}
