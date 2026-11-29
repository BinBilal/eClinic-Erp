using System.Security.Claims;
using eClinic.Identity.Application.Abstractions;
using eClinic.SharedContracts.Authorization;
using Microsoft.AspNetCore.Http;

namespace eClinic.Identity.Infrastructure.Security;

public sealed class CurrentUserService(IHttpContextAccessor httpContextAccessor) : ICurrentUserService
{
    private ClaimsPrincipal? Principal => httpContextAccessor.HttpContext?.User;

    public Guid? UserId
    {
        get
        {
            var raw = Principal?.FindFirstValue(ClaimTypes.NameIdentifier);
            return Guid.TryParse(raw, out var id) ? id : null;
        }
    }

    public string? Email => Principal?.FindFirstValue(ClaimTypes.Email);

    public Guid? TenantId
    {
        get
        {
            var raw = Principal?.FindFirstValue("tenant_id");
            return Guid.TryParse(raw, out var id) ? id : null;
        }
    }

    public bool IsSuperAdmin => Principal?.IsInRole(RoleNames.SuperAdmin) ?? false;

    public bool IsAuthenticated => Principal?.Identity?.IsAuthenticated ?? false;
}
