using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using eClinic.SharedContracts.Authorization;
using eClinic.SharedContracts.Tenancy;
using eClinic.SharedKernel.Tenancy;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Filters;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Options;
using Microsoft.IdentityModel.Tokens;
using Microsoft.OpenApi;

namespace eClinic.ServiceDefaults;

public sealed class PermissionRequirement(string permission) : IAuthorizationRequirement
{
    public string Permission { get; } = permission;
}

/// <summary>
/// Strictly checks granted permission claims. No role receives a wildcard bypass across private tenant boundaries.
/// </summary>
public sealed class PermissionAuthorizationHandler : AuthorizationHandler<PermissionRequirement>
{
    protected override Task HandleRequirementAsync(
        AuthorizationHandlerContext context,
        PermissionRequirement requirement)
    {
        if (context.User.Identity?.IsAuthenticated == true &&
            context.User.HasClaim(c => c.Type == Permissions.ClaimType && c.Value == requirement.Permission))
        {
            context.Succeed(requirement);
        }

        return Task.CompletedTask;
    }
}

public sealed class PermissionPolicyProvider(IOptions<AuthorizationOptions> options)
    : DefaultAuthorizationPolicyProvider(options)
{
    public const string PolicyPrefix = "PERM:";

    public override async Task<AuthorizationPolicy?> GetPolicyAsync(string policyName)
    {
        if (policyName.StartsWith(PolicyPrefix, StringComparison.Ordinal))
        {
            var permission = policyName[PolicyPrefix.Length..];
            return new AuthorizationPolicyBuilder()
                .RequireAuthenticatedUser()
                .AddRequirements(new PermissionRequirement(permission))
                .Build();
        }

        return await base.GetPolicyAsync(policyName);
    }
}

public sealed class RequirePermissionAttribute(string permission)
    : AuthorizeAttribute($"{PermissionPolicyProvider.PolicyPrefix}{permission}");

/// <summary>
/// Enforces that an endpoint is accessible ONLY by an authenticated tenant user (Pharmacy or Pharmaceutical)
/// with a valid server-assigned TenantId. Super Admin and un-tenanted callers are rejected with 403 Forbidden.
/// </summary>
[AttributeUsage(AttributeTargets.Class | AttributeTargets.Method)]
public sealed class RequireTenantScopeAttribute : Attribute, IAuthorizationFilter
{
    private readonly TenantType? _requiredBusinessType;

    public RequireTenantScopeAttribute()
    {
        _requiredBusinessType = null;
    }

    public RequireTenantScopeAttribute(TenantType requiredBusinessType)
    {
        _requiredBusinessType = requiredBusinessType;
    }

    public void OnAuthorization(AuthorizationFilterContext context)
    {
        var tenantContext = context.HttpContext.RequestServices.GetRequiredService<ITenantContext>();
        if (!tenantContext.IsAuthenticated)
        {
            context.Result = new UnauthorizedResult();
            return;
        }

        if (tenantContext.IsSuperAdmin || !tenantContext.HasTenant)
        {
            context.Result = new ObjectResult(new ProblemDetails
            {
                Status = StatusCodes.Status403Forbidden,
                Title = "tenant.scope_required",
                Detail = "Private tenant operational endpoints require a tenant-scoped account and cannot be accessed by Platform Super Admin."
            })
            {
                StatusCode = StatusCodes.Status403Forbidden
            };
            return;
        }

        if (_requiredBusinessType.HasValue &&
            !string.Equals(tenantContext.TenantType, _requiredBusinessType.Value.ToString(), StringComparison.OrdinalIgnoreCase))
        {
            context.Result = new ObjectResult(new ProblemDetails
            {
                Status = StatusCodes.Status403Forbidden,
                Title = "tenant.business_type_mismatch",
                Detail = $"This module is restricted to {_requiredBusinessType.Value} tenants."
            })
            {
                StatusCode = StatusCodes.Status403Forbidden
            };
        }
    }
}

/// <summary>
/// Restricts an endpoint strictly to Platform Super Admin accounts.
/// </summary>
[AttributeUsage(AttributeTargets.Class | AttributeTargets.Method)]
public sealed class RequirePlatformScopeAttribute : Attribute, IAuthorizationFilter
{
    public void OnAuthorization(AuthorizationFilterContext context)
    {
        var tenantContext = context.HttpContext.RequestServices.GetRequiredService<ITenantContext>();
        if (!tenantContext.IsAuthenticated)
        {
            context.Result = new UnauthorizedResult();
            return;
        }

        if (!tenantContext.IsSuperAdmin || tenantContext.HasTenant)
        {
            context.Result = new ObjectResult(new ProblemDetails
            {
                Status = StatusCodes.Status403Forbidden,
                Title = "platform.scope_required",
                Detail = "This resource is restricted to MI'AH ICT Solutions Platform Administrators."
            })
            {
                StatusCode = StatusCodes.Status403Forbidden
            };
        }
    }
}

/// <summary>
/// Validates internal service-to-service calls using a configured shared service key in constant time.
/// </summary>
[AttributeUsage(AttributeTargets.Class | AttributeTargets.Method)]
public sealed class RequireInternalServiceKeyAttribute : Attribute, IAuthorizationFilter
{
    public const string HeaderName = "X-Internal-Service-Key";

    public void OnAuthorization(AuthorizationFilterContext context)
    {
        var config = context.HttpContext.RequestServices.GetRequiredService<IConfiguration>();
        var expected = config["InternalService:Key"];
        if (string.IsNullOrWhiteSpace(expected))
        {
            var env = context.HttpContext.RequestServices.GetRequiredService<IHostEnvironment>();
            expected = env.IsDevelopment()
                ? "eClinic-Dev-Internal-Service-Key-Change-In-Prod"
                : string.Empty;
        }

        if (string.IsNullOrWhiteSpace(expected) ||
            !context.HttpContext.Request.Headers.TryGetValue(HeaderName, out var providedValues))
        {
            context.Result = new UnauthorizedResult();
            return;
        }

        var provided = providedValues.FirstOrDefault() ?? string.Empty;
        var expectedBytes = Encoding.UTF8.GetBytes(expected);
        var providedBytes = Encoding.UTF8.GetBytes(provided);

        if (expectedBytes.Length != providedBytes.Length ||
            !CryptographicOperations.FixedTimeEquals(expectedBytes, providedBytes))
        {
            context.Result = new UnauthorizedResult();
        }
    }
}

public sealed class HttpTenantContext(IHttpContextAccessor httpContextAccessor) : ITenantContext
{
    public Guid? TenantId
    {
        get
        {
            var raw = httpContextAccessor.HttpContext?.User.FindFirstValue("tenant_id");
            return Guid.TryParse(raw, out var parsed) && parsed != Guid.Empty ? parsed : null;
        }
    }

    public string TenantType =>
        httpContextAccessor.HttpContext?.User.FindFirstValue("tenant_type") ?? string.Empty;

    public bool IsSuperAdmin =>
        httpContextAccessor.HttpContext?.User.IsInRole(RoleNames.SuperAdmin) ?? false;

    public bool IsAuthenticated =>
        httpContextAccessor.HttpContext?.User.Identity?.IsAuthenticated ?? false;

    public bool HasTenant => TenantId.HasValue && TenantId.Value != Guid.Empty;

    public Guid EnsureTenantId()
    {
        if (IsSuperAdmin)
            throw new UnauthorizedAccessException("Platform Super Admin cannot assume a private tenant context.");

        return TenantId ?? throw new UnauthorizedAccessException("Authoritative server tenant context is missing.");
    }
}

public sealed class HttpCurrentUser(IHttpContextAccessor httpContextAccessor) : ICurrentUser
{
    public Guid? UserId
    {
        get
        {
            var raw = httpContextAccessor.HttpContext?.User.FindFirstValue(ClaimTypes.NameIdentifier)
                ?? httpContextAccessor.HttpContext?.User.FindFirstValue("sub");
            return Guid.TryParse(raw, out var parsed) && parsed != Guid.Empty ? parsed : null;
        }
    }

    public string? Email =>
        httpContextAccessor.HttpContext?.User.FindFirstValue(ClaimTypes.Email)
        ?? httpContextAccessor.HttpContext?.User.FindFirstValue("email");

    public IReadOnlyCollection<string> Roles =>
        httpContextAccessor.HttpContext?.User.FindAll(ClaimTypes.Role).Select(c => c.Value).ToArray() ?? [];

    public IReadOnlyCollection<string> Permissions =>
        httpContextAccessor.HttpContext?.User.FindAll(eClinic.SharedContracts.Authorization.Permissions.ClaimType).Select(c => c.Value).ToArray() ?? [];

    public bool IsAuthenticated =>
        httpContextAccessor.HttpContext?.User.Identity?.IsAuthenticated ?? false;

    public bool HasPermission(string permission) =>
        IsAuthenticated && Permissions.Contains(permission, StringComparer.Ordinal);
}

/// <summary>
/// Rejects any authenticated request where a client attempts to supply a TenantId header or query parameter
/// that conflicts with the authenticated server-side JWT tenant_id claim.
/// </summary>
public sealed class TenantValidationMiddleware(RequestDelegate next)
{
    public async Task InvokeAsync(HttpContext context, ITenantContext tenantContext)
    {
        if (tenantContext.IsAuthenticated)
        {
            if (context.Request.Headers.TryGetValue("X-Tenant-Id", out var headerTenantRaw))
            {
                if (tenantContext.IsSuperAdmin ||
                    !Guid.TryParse(headerTenantRaw.FirstOrDefault(), out var headerTenantId) ||
                    tenantContext.TenantId != headerTenantId)
                {
                    await RejectCrossTenantAsync(context, "Client-supplied X-Tenant-Id header is forbidden or mismatched.");
                    return;
                }
            }

            if (!tenantContext.IsSuperAdmin && !tenantContext.HasTenant)
            {
                await RejectCrossTenantAsync(context, "Authenticated non-platform account is missing an authoritative tenant_id claim.");
                return;
            }
        }

        await next(context);
    }

    private static async Task RejectCrossTenantAsync(HttpContext context, string detail)
    {
        context.Response.StatusCode = StatusCodes.Status403Forbidden;
        await context.Response.WriteAsJsonAsync(new ProblemDetails
        {
            Status = StatusCodes.Status403Forbidden,
            Title = "Cross-tenant access denied",
            Detail = detail
        });
    }
}

public static class ServiceDefaultsExtensions
{
    public static string ResolveJwtSigningKey(IConfiguration configuration, IHostEnvironment? environment = null)
    {
        var configured = configuration["Jwt:SigningKey"];
        if (!string.IsNullOrWhiteSpace(configured))
        {
            if (configured.Length < 32)
                throw new InvalidOperationException("Jwt:SigningKey must be at least 32 characters.");
            return configured;
        }

        if (environment is not null && !environment.IsDevelopment())
        {
            throw new InvalidOperationException("Jwt:SigningKey must be configured in non-Development environments.");
        }

        return "eClinic-Dev-Only-SigningKey-Replace-In-Prod-Min32Chars!";
    }

    public static IServiceCollection AddEClinicServiceDefaults(
        this IServiceCollection services,
        IConfiguration configuration,
        string serviceTitle,
        IHostEnvironment? environment = null)
    {
        services.AddHttpContextAccessor();
        services.AddScoped<ITenantContext, HttpTenantContext>();
        services.AddScoped<ICurrentUser, HttpCurrentUser>();
        services.AddSingleton<IDateTimeProvider, SystemDateTimeProvider>();
        services.AddSingleton<IAuthorizationPolicyProvider, PermissionPolicyProvider>();
        services.AddSingleton<IAuthorizationHandler, PermissionAuthorizationHandler>();

        var jwtIssuer = configuration["Jwt:Issuer"] ?? "https://identity.eclinic.miahict.so";
        var jwtAudience = configuration["Jwt:Audience"] ?? "eclinic-erp-clients";
        var signingKey = ResolveJwtSigningKey(configuration, environment);

        services.AddAuthentication(options =>
        {
            options.DefaultAuthenticateScheme = JwtBearerDefaults.AuthenticationScheme;
            options.DefaultChallengeScheme = JwtBearerDefaults.AuthenticationScheme;
        }).AddJwtBearer(options =>
        {
            options.RequireHttpsMetadata = environment is not null && environment.IsProduction();
            options.TokenValidationParameters = new TokenValidationParameters
            {
                ValidateIssuer = true,
                ValidIssuer = jwtIssuer,
                ValidateAudience = true,
                ValidAudience = jwtAudience,
                ValidateIssuerSigningKey = true,
                IssuerSigningKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(signingKey)),
                ValidateLifetime = true,
                ClockSkew = TimeSpan.Zero,
                NameClaimType = ClaimTypes.NameIdentifier,
                RoleClaimType = ClaimTypes.Role
            };
        });

        services.AddAuthorization();
        services.AddControllers();
        services.AddEndpointsApiExplorer();
        services.AddHealthChecks();
        services.AddSwaggerGen(c =>
        {
            c.SwaggerDoc("v1", new OpenApiInfo { Title = $"eClinic ERP — {serviceTitle}", Version = "v1" });
            var scheme = new OpenApiSecurityScheme
            {
                Name = "Authorization",
                Type = SecuritySchemeType.Http,
                Scheme = "bearer",
                BearerFormat = "JWT",
                In = ParameterLocation.Header,
                Description = "Enter JWT Bearer token"
            };
            c.AddSecurityDefinition("Bearer", scheme);
            c.AddSecurityRequirement(document => new OpenApiSecurityRequirement
            {
                [new OpenApiSecuritySchemeReference("Bearer", document)] = []
            });
        });

        return services;
    }

    public static WebApplication UseEClinicServiceDefaults(this WebApplication app)
    {
        app.UseSwagger();
        app.UseSwaggerUI();
        app.UseAuthentication();
        app.UseMiddleware<TenantValidationMiddleware>();
        app.UseAuthorization();
        app.MapHealthChecks("/health");
        app.MapControllers();
        return app;
    }
}
