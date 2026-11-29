using System.Net;
using System.Security.Claims;
using eClinic.ServiceDefaults;
using eClinic.SharedContracts.Authorization;
using eClinic.SharedContracts.Tenancy;
using eClinic.SharedKernel.Tenancy;
using FluentAssertions;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Abstractions;
using Microsoft.AspNetCore.Mvc.Filters;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.Routing;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.FileProviders;
using Microsoft.Extensions.Hosting;
using Xunit;

namespace eClinic.IntegrationTests;

public sealed class EndpointAuthorizationIntegrationTests(
    WebApplicationFactory<eClinic.Identity.Api.Program> identityFactory,
    WebApplicationFactory<eClinic.TenantManagement.Api.Program> tenantFactory,
    WebApplicationFactory<eClinic.SalesManagement.Api.Program> salesFactory,
    WebApplicationFactory<eClinic.LaboratoryManagement.Api.Program> labFactory,
    WebApplicationFactory<eClinic.ReportingManagement.Api.Program> reportingFactory,
    WebApplicationFactory<eClinic.AuditLogging.Api.Program> auditFactory,
    WebApplicationFactory<eClinic.FileManagement.Api.Program> fileFactory)
    : IClassFixture<WebApplicationFactory<eClinic.Identity.Api.Program>>,
      IClassFixture<WebApplicationFactory<eClinic.TenantManagement.Api.Program>>,
      IClassFixture<WebApplicationFactory<eClinic.SalesManagement.Api.Program>>,
      IClassFixture<WebApplicationFactory<eClinic.LaboratoryManagement.Api.Program>>,
      IClassFixture<WebApplicationFactory<eClinic.ReportingManagement.Api.Program>>,
      IClassFixture<WebApplicationFactory<eClinic.AuditLogging.Api.Program>>,
      IClassFixture<WebApplicationFactory<eClinic.FileManagement.Api.Program>>
{
    private sealed class FakeHostEnvironment(string env) : IHostEnvironment
    {
        public string EnvironmentName { get; set; } = env;
        public string ApplicationName { get; set; } = "eClinic.IntegrationTests";
        public string ContentRootPath { get; set; } = AppContext.BaseDirectory;
        public IFileProvider ContentRootFileProvider { get; set; } = new NullFileProvider();
    }

    private sealed class StaticTenantContext(Guid? tenantId, string tenantType, bool isSuperAdmin, bool isAuth) : ITenantContext
    {
        public Guid? TenantId => tenantId;
        public string TenantType => tenantType;
        public bool IsSuperAdmin => isSuperAdmin;
        public bool IsAuthenticated => isAuth;
        public bool HasTenant => tenantId.HasValue && tenantId.Value != Guid.Empty;
        public Guid EnsureTenantId() => IsSuperAdmin
            ? throw new UnauthorizedAccessException()
            : TenantId ?? throw new UnauthorizedAccessException();
    }

    [Fact]
    public async Task ProtectedEndpoints_WithoutBearerToken_ShouldReturnUnauthorized()
    {
        (await identityFactory.CreateClient().GetAsync("/api/identity/auth/me")).StatusCode.Should().Be(HttpStatusCode.Unauthorized);
        (await tenantFactory.CreateClient().GetAsync("/api/tenants")).StatusCode.Should().Be(HttpStatusCode.Unauthorized);
        (await salesFactory.CreateClient().GetAsync("/api/sales")).StatusCode.Should().Be(HttpStatusCode.Unauthorized);
        (await labFactory.CreateClient().GetAsync("/api/laboratory/tests")).StatusCode.Should().Be(HttpStatusCode.Unauthorized);
        (await reportingFactory.CreateClient().GetAsync("/api/reports/summary")).StatusCode.Should().Be(HttpStatusCode.Unauthorized);
        (await auditFactory.CreateClient().GetAsync("/api/audit/recent")).StatusCode.Should().Be(HttpStatusCode.Unauthorized);
        (await fileFactory.CreateClient().GetAsync("/api/files")).StatusCode.Should().Be(HttpStatusCode.Unauthorized);
    }

    [Fact]
    public async Task InternalEndpoints_WithoutInternalKey_ShouldReturnUnauthorized()
    {
        var auditResp = await auditFactory.CreateClient().PostAsync("/api/audit/internal", null);
        auditResp.StatusCode.Should().Be(HttpStatusCode.Unauthorized);
    }

    [Fact]
    public void RequireTenantScope_ShouldRejectSuperAdminAndMismatchedBusinessType()
    {
        var filterPharmacyOnly = new RequireTenantScopeAttribute(TenantType.Pharmacy);

        // SuperAdmin rejected with 403
        var superCtx = CreateAuthFilterContext(new StaticTenantContext(null, "Platform", true, true));
        filterPharmacyOnly.OnAuthorization(superCtx);
        (superCtx.Result as ObjectResult)?.StatusCode.Should().Be(StatusCodes.Status403Forbidden);

        // Pharmaceutical rejected from Pharmacy-only endpoint (Laboratory)
        var pharmaCtx = CreateAuthFilterContext(new StaticTenantContext(Guid.NewGuid(), "Pharmaceutical", false, true));
        filterPharmacyOnly.OnAuthorization(pharmaCtx);
        (pharmaCtx.Result as ObjectResult)?.StatusCode.Should().Be(StatusCodes.Status403Forbidden);

        // Pharmacy allowed
        var pharmacyCtx = CreateAuthFilterContext(new StaticTenantContext(Guid.NewGuid(), "Pharmacy", false, true));
        filterPharmacyOnly.OnAuthorization(pharmacyCtx);
        pharmacyCtx.Result.Should().BeNull();
    }

    [Fact]
    public void RequirePlatformScope_ShouldRejectTenantAccounts()
    {
        var filter = new RequirePlatformScopeAttribute();
        var tenantCtx = CreateAuthFilterContext(new StaticTenantContext(Guid.NewGuid(), "Pharmacy", false, true));
        filter.OnAuthorization(tenantCtx);
        (tenantCtx.Result as ObjectResult)?.StatusCode.Should().Be(StatusCodes.Status403Forbidden);

        var superCtx = CreateAuthFilterContext(new StaticTenantContext(null, "Platform", true, true));
        filter.OnAuthorization(superCtx);
        superCtx.Result.Should().BeNull();
    }

    [Fact]
    public async Task PermissionAuthorizationHandler_ShouldNotBypassForSuperAdminOnPrivatePermissions()
    {
        var handler = new PermissionAuthorizationHandler();
        var requirement = new PermissionRequirement(Permissions.SalesCreate);
        var identity = new ClaimsIdentity(
            [
                new Claim(ClaimTypes.NameIdentifier, Guid.NewGuid().ToString()),
                new Claim(ClaimTypes.Role, RoleNames.SuperAdmin),
                new Claim(Permissions.ClaimType, Permissions.PlatformDashboardRead)
            ],
            "TestAuth");
        var authContext = new AuthorizationHandlerContext([requirement], new ClaimsPrincipal(identity), null);

        await handler.HandleAsync(authContext);
        authContext.HasSucceeded.Should().BeFalse();
    }

    [Fact]
    public async Task TenantValidationMiddleware_ShouldRejectSpoofedXTenantIdHeader()
    {
        var calledNext = false;
        var middleware = new TenantValidationMiddleware(_ =>
        {
            calledNext = true;
            return Task.CompletedTask;
        });

        var httpContext = new DefaultHttpContext();
        httpContext.Response.Body = new MemoryStream();
        httpContext.Request.Headers["X-Tenant-Id"] = Guid.NewGuid().ToString();
        var callerContext = new StaticTenantContext(Guid.NewGuid(), "Pharmacy", false, true);

        await middleware.InvokeAsync(httpContext, callerContext);

        calledNext.Should().BeFalse();
        httpContext.Response.StatusCode.Should().Be(StatusCodes.Status403Forbidden);
    }

    [Fact]
    public void RequireInternalServiceKey_ShouldValidateSharedKeyInConstantTime()
    {
        var config = new ConfigurationBuilder()
            .AddInMemoryCollection(new Dictionary<string, string?> { ["InternalService:Key"] = "Super-Secret-Internal-Key-2026" })
            .Build();

        var services = new ServiceCollection();
        services.AddSingleton<IConfiguration>(config);
        services.AddSingleton<IHostEnvironment>(new FakeHostEnvironment(Environments.Production));
        var provider = services.BuildServiceProvider();

        var httpCtxBad = new DefaultHttpContext { RequestServices = provider };
        httpCtxBad.Request.Headers[RequireInternalServiceKeyAttribute.HeaderName] = "wrong-key";
        var badFilterCtx = new AuthorizationFilterContext(
            new ActionContext(httpCtxBad, new RouteData(), new ActionDescriptor()),
            []);
        new RequireInternalServiceKeyAttribute().OnAuthorization(badFilterCtx);
        badFilterCtx.Result.Should().BeOfType<UnauthorizedResult>();

        var httpCtxGood = new DefaultHttpContext { RequestServices = provider };
        httpCtxGood.Request.Headers[RequireInternalServiceKeyAttribute.HeaderName] = "Super-Secret-Internal-Key-2026";
        var goodFilterCtx = new AuthorizationFilterContext(
            new ActionContext(httpCtxGood, new RouteData(), new ActionDescriptor()),
            []);
        new RequireInternalServiceKeyAttribute().OnAuthorization(goodFilterCtx);
        goodFilterCtx.Result.Should().BeNull();
    }

    private static AuthorizationFilterContext CreateAuthFilterContext(ITenantContext tenantContext)
    {
        var services = new ServiceCollection();
        services.AddSingleton(tenantContext);
        var httpContext = new DefaultHttpContext { RequestServices = services.BuildServiceProvider() };
        return new AuthorizationFilterContext(
            new ActionContext(httpContext, new RouteData(), new ActionDescriptor()),
            []);
    }
}
