using System.IdentityModel.Tokens.Jwt;
using eClinic.Identity.Application.Abstractions;
using eClinic.Identity.Domain.Entities;
using eClinic.Identity.Domain.Enums;
using eClinic.Identity.Infrastructure.Identity;
using eClinic.Identity.Infrastructure.Persistence;
using eClinic.Identity.Infrastructure.Security;
using eClinic.ServiceDefaults;
using eClinic.SharedContracts.Authorization;
using eClinic.SharedContracts.Tenancy;
using FluentAssertions;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.FileProviders;
using Microsoft.Extensions.Hosting;
using Xunit;

namespace eClinic.UnitTests.Identity;

public sealed class TokenAndAuthSecurityTests
{
    private sealed class FakeHostEnvironment(string environmentName) : IHostEnvironment
    {
        public string EnvironmentName { get; set; } = environmentName;
        public string ApplicationName { get; set; } = "eClinic.UnitTests";
        public string ContentRootPath { get; set; } = AppContext.BaseDirectory;
        public IFileProvider ContentRootFileProvider { get; set; } = new NullFileProvider();
    }

    private static IConfiguration BuildTestConfig() =>
        new ConfigurationBuilder()
            .AddInMemoryCollection(new Dictionary<string, string?>
            {
                ["Jwt:Issuer"] = "https://identity.eclinic.miahict.so",
                ["Jwt:Audience"] = "eclinic-erp-clients",
                ["Jwt:SigningKey"] = "Test-Signing-Key-At-Least-32-Characters-Long!!",
                ["Jwt:AccessTokenMinutes"] = "15",
                ["Jwt:RefreshTokenDays"] = "14"
            })
            .Build();

    [Fact]
    public void TokenHasher_ShouldProduceDeterministicSha256_AndNeverReturnPlainText()
    {
        const string raw = "secret-refresh-token-value";
        var hash1 = TokenHasher.ComputeSha256(raw);
        var hash2 = TokenHasher.ComputeSha256(raw);

        hash1.Should().Be(hash2);
        hash1.Should().NotBe(raw);
        hash1.Should().HaveLength(64);
    }

    [Fact]
    public void JwtTokenService_ShouldIncludeTenantAndPermissionClaims()
    {
        var tenantId = Guid.NewGuid();
        var user = new ApplicationUser
        {
            Id = Guid.NewGuid(),
            Email = "pharmacist@alshifa.so",
            FullName = "Dr. Hassan",
            TenantId = tenantId,
            TenantType = TenantType.Pharmacy,
            MustChangePassword = true
        };

        var service = new JwtTokenService(BuildTestConfig());
        var generated = service.GenerateAccessToken(
            user,
            [RoleNames.PharmacyAdmin],
            [Permissions.SalesCreate, Permissions.LaboratoryManage]);

        var parsed = new JwtSecurityTokenHandler().ReadJwtToken(generated.AccessToken);

        parsed.Issuer.Should().Be("https://identity.eclinic.miahict.so");
        parsed.Audiences.Should().Contain("eclinic-erp-clients");
        parsed.Claims.Should().Contain(c => c.Type == "tenant_id" && c.Value == tenantId.ToString());
        parsed.Claims.Should().Contain(c => c.Type == "tenant_type" && c.Value == "Pharmacy");
        parsed.Claims.Should().Contain(c => c.Type == "must_change_password" && c.Value == "true");
        parsed.Claims.Should().Contain(c => c.Type == Permissions.ClaimType && c.Value == Permissions.SalesCreate);
    }

    [Fact]
    public void SuperAdminPermissions_ShouldExcludeAllPrivateTenantOperationalPermissions()
    {
        Permissions.SuperAdminPermissions.Should().Contain(Permissions.PlatformDashboardRead);
        Permissions.SuperAdminPermissions.Should().Contain(Permissions.ApplicationsReview);
        Permissions.SuperAdminPermissions.Should().NotContain(Permissions.ProductsRead);
        Permissions.SuperAdminPermissions.Should().NotContain(Permissions.ProductsManage);
        Permissions.SuperAdminPermissions.Should().NotContain(Permissions.InventoryRead);
        Permissions.SuperAdminPermissions.Should().NotContain(Permissions.SalesCreate);
        Permissions.SuperAdminPermissions.Should().NotContain(Permissions.PurchasingManage);
        Permissions.SuperAdminPermissions.Should().NotContain(Permissions.CustomersManage);
        Permissions.SuperAdminPermissions.Should().NotContain(Permissions.FinanceManage);
        Permissions.SuperAdminPermissions.Should().NotContain(Permissions.LaboratoryManage);
    }

    [Fact]
    public void ResolveJwtSigningKey_ShouldFailInProductionWhenMissingOrTooShort()
    {
        var emptyConfig = new ConfigurationBuilder()
            .AddInMemoryCollection(new Dictionary<string, string?> { ["Jwt:SigningKey"] = "" })
            .Build();

        var shortConfig = new ConfigurationBuilder()
            .AddInMemoryCollection(new Dictionary<string, string?> { ["Jwt:SigningKey"] = "too-short" })
            .Build();

        var prodEnv = new FakeHostEnvironment(Environments.Production);

        var actMissing = () => ServiceDefaultsExtensions.ResolveJwtSigningKey(emptyConfig, prodEnv);
        var actShort = () => ServiceDefaultsExtensions.ResolveJwtSigningKey(shortConfig, prodEnv);

        actMissing.Should().Throw<InvalidOperationException>();
        actShort.Should().Throw<InvalidOperationException>();
    }

    [Fact]
    public async Task RefreshTokenService_ShouldRotateToken_AndRevokeFamilyOnReuse()
    {
        var options = new DbContextOptionsBuilder<IdentityDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString())
            .Options;

        await using var db = new IdentityDbContext(options);
        var user = new ApplicationUser
        {
            Id = Guid.NewGuid(),
            Email = "ops@benaadir.so",
            UserName = "ops@benaadir.so",
            FullName = "Abdirahman",
            TenantId = Guid.NewGuid(),
            TenantType = TenantType.Pharmaceutical,
            IsActive = true
        };
        db.Users.Add(user);

        var audit = new IdentityAuditPublisher(db);
        var service = new RefreshTokenService(db, BuildTestConfig(), audit);
        var initial = service.CreateRefreshToken("127.0.0.1", "UnitTest");

        db.RefreshTokens.Add(new RefreshToken
        {
            UserId = user.Id,
            SessionId = Guid.NewGuid(),
            TokenHash = initial.TokenHash,
            ExpiresAtUtc = initial.ExpiresAtUtc,
            CreatedByIp = "127.0.0.1",
            DeviceInfo = "UnitTest"
        });
        await db.SaveChangesAsync();

        var firstRotate = await service.RotateRefreshTokenAsync(initial.PlainTextToken, "127.0.0.1");
        firstRotate.IsSuccess.Should().BeTrue();
        var rotatedPlainToken = firstRotate.Value.PlainNewToken;
        rotatedPlainToken.Should().NotBe(initial.PlainTextToken);

        var replay = await service.RotateRefreshTokenAsync(initial.PlainTextToken, "127.0.0.1");
        replay.IsFailure.Should().BeTrue();

        var activeRemaining = await db.RefreshTokens.CountAsync(rt => rt.UserId == user.Id && rt.RevokedAtUtc == null);
        activeRemaining.Should().Be(0);
    }

    [Fact]
    public async Task RefreshTokenService_ShouldRejectRotation_WhenSessionIsRevoked()
    {
        var options = new DbContextOptionsBuilder<IdentityDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString())
            .Options;

        await using var db = new IdentityDbContext(options);
        var tenantId = Guid.NewGuid();
        var user = new ApplicationUser
        {
            Id = Guid.NewGuid(),
            Email = "cashier@alshifa.so",
            UserName = "cashier@alshifa.so",
            FullName = "Amina",
            TenantId = tenantId,
            TenantType = TenantType.Pharmacy,
            IsActive = true
        };
        var session = new UserSession
        {
            UserId = user.Id,
            TenantId = tenantId,
            IpAddress = "127.0.0.1",
            DeviceInfo = "POS",
            IsRevoked = true,
            RevokedAtUtc = DateTime.UtcNow
        };
        db.Users.Add(user);
        db.UserSessions.Add(session);

        var service = new RefreshTokenService(db, BuildTestConfig(), new IdentityAuditPublisher(db));
        var initial = service.CreateRefreshToken("127.0.0.1", "POS");
        db.RefreshTokens.Add(new RefreshToken
        {
            UserId = user.Id,
            SessionId = session.Id,
            TokenHash = initial.TokenHash,
            ExpiresAtUtc = initial.ExpiresAtUtc,
            CreatedByIp = "127.0.0.1",
            DeviceInfo = "POS"
        });
        await db.SaveChangesAsync();

        var res = await service.RotateRefreshTokenAsync(initial.PlainTextToken, "127.0.0.1");
        res.IsFailure.Should().BeTrue();
        res.Error.Code.Should().Be("auth.session_revoked");
    }

    [Fact]
    public async Task ProvisionSuperAdminOnStartupAsync_ShouldCreatePlatformScopedHashedAdmin_AndBeIdempotent()
    {
        var dbName = $"identity-seed-{Guid.NewGuid()}";
        var services = new ServiceCollection();
        services.AddLogging();
        services.AddDbContext<IdentityDbContext>(o => o.UseInMemoryDatabase(dbName));
        services.AddIdentityCore<ApplicationUser>(options =>
            {
                options.Password.RequireDigit = true;
                options.Password.RequireLowercase = true;
                options.Password.RequireUppercase = true;
                options.Password.RequireNonAlphanumeric = false;
                options.Password.RequiredLength = 8;
                options.User.RequireUniqueEmail = true;
            })
            .AddRoles<ApplicationRole>()
            .AddEntityFrameworkStores<IdentityDbContext>();

        await using var provider = services.BuildServiceProvider();

        const string email = "platform.owner@miah-test.so";
        const string initialSecret = "MiahTest#987654";

        var config = new ConfigurationBuilder()
            .AddInMemoryCollection(new Dictionary<string, string?>
            {
                ["InitialProvisioning:SuperAdmin:Email"] = email,
                ["InitialProvisioning:SuperAdmin:FullName"] = "MI'AH Platform Owner",
                ["InitialProvisioning:SuperAdmin:Password"] = initialSecret,
                ["InitialProvisioning:SuperAdmin:MustChangePassword"] = "false"
            })
            .Build();

        await IdentitySeeder.ProvisionSuperAdminOnStartupAsync(provider, config);
        // Second invocation with different credentials must not duplicate or overwrite existing SuperAdmin
        var secondConfig = new ConfigurationBuilder()
            .AddInMemoryCollection(new Dictionary<string, string?>
            {
                ["InitialProvisioning:SuperAdmin:Email"] = "second.owner@miah-test.so",
                ["InitialProvisioning:SuperAdmin:FullName"] = "Duplicate Owner",
                ["InitialProvisioning:SuperAdmin:Password"] = "OtherTest#987654"
            })
            .Build();

        await IdentitySeeder.ProvisionSuperAdminOnStartupAsync(provider, secondConfig);

        using var scope = provider.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<IdentityDbContext>();
        var userManager = scope.ServiceProvider.GetRequiredService<UserManager<ApplicationUser>>();
        var roleManager = scope.ServiceProvider.GetRequiredService<RoleManager<ApplicationRole>>();

        var users = await db.Users.IgnoreQueryFilters().ToListAsync();
        users.Should().HaveCount(1);

        var admin = users.Single();
        admin.Email.Should().Be(email);
        admin.TenantId.Should().BeNull();
        admin.TenantType.Should().Be(TenantType.Platform);
        admin.IsActive.Should().BeTrue();
        admin.MustChangePassword.Should().BeFalse();
        admin.PasswordHash.Should().NotBeNullOrWhiteSpace();
        admin.PasswordHash.Should().NotBe(initialSecret);

        (await userManager.CheckPasswordAsync(admin, initialSecret)).Should().BeTrue();
        (await userManager.IsInRoleAsync(admin, RoleNames.SuperAdmin)).Should().BeTrue();

        var superAdminRole = await roleManager.FindByNameAsync(RoleNames.SuperAdmin);
        superAdminRole.Should().NotBeNull();
        var grantedCodes = await db.RolePermissions
            .Where(rp => rp.RoleId == superAdminRole!.Id)
            .Select(rp => rp.Permission.Code)
            .ToListAsync();
        grantedCodes.Should().BeEquivalentTo(Permissions.SuperAdminPermissions);
    }

    [Fact]
    public async Task ProvisionSuperAdminOnStartupAsync_ShouldSkip_WhenConfigHasPlaceholderOrMissingPassword()
    {
        var dbName = $"identity-skip-{Guid.NewGuid()}";
        var services = new ServiceCollection();
        services.AddLogging();
        services.AddDbContext<IdentityDbContext>(o => o.UseInMemoryDatabase(dbName));
        services.AddIdentityCore<ApplicationUser>()
            .AddRoles<ApplicationRole>()
            .AddEntityFrameworkStores<IdentityDbContext>();

        await using var provider = services.BuildServiceProvider();

        var placeholderConfig = new ConfigurationBuilder()
            .AddInMemoryCollection(new Dictionary<string, string?>
            {
                ["InitialProvisioning:SuperAdmin:Email"] = "platform.owner@miah-test.so",
                ["InitialProvisioning:SuperAdmin:Password"] = "REPLACE_WITH_STRONG_PASSWORD"
            })
            .Build();

        await IdentitySeeder.ProvisionSuperAdminOnStartupAsync(provider, placeholderConfig);

        using var scope = provider.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<IdentityDbContext>();
        (await db.Users.IgnoreQueryFilters().CountAsync()).Should().Be(0);
    }
}
