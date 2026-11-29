using eClinic.Identity.Application.Abstractions;
using eClinic.Identity.Contracts.Requests;
using eClinic.Identity.Contracts.Responses;
using eClinic.Identity.Infrastructure.Persistence;
using eClinic.ServiceDefaults;
using eClinic.SharedContracts.Authorization;
using eClinic.SharedContracts.Tenancy;
using FluentValidation;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace eClinic.Identity.Api.Controllers;

[ApiController]
[Route("api/identity/roles")]
[Authorize]
public sealed class RolesController(IRoleService roleService) : ControllerBase
{
    [HttpGet]
    [RequirePermission(Permissions.RolesRead)]
    public async Task<IActionResult> GetAll(CancellationToken ct)
    {
        var result = await roleService.GetRolesAsync(ct);
        return Ok(new ApiResponse<IReadOnlyList<RoleDto>>(true, result.Value));
    }

    [HttpPost]
    [RequirePermission(Permissions.RolesManage)]
    public async Task<IActionResult> Create([FromBody] CreateRoleRequest request, CancellationToken ct)
    {
        var result = await roleService.CreateRoleAsync(request, ct);
        return result.IsSuccess
            ? Ok(new ApiResponse<RoleDto>(true, result.Value))
            : Problem(statusCode: result.Error.StatusCode, title: result.Error.Code, detail: result.Error.Message);
    }

    [HttpPut("{id:guid}")]
    [RequirePermission(Permissions.RolesManage)]
    public async Task<IActionResult> Update(Guid id, [FromBody] UpdateRoleRequest request, CancellationToken ct)
    {
        var result = await roleService.UpdateRoleAsync(id, request, ct);
        return result.IsSuccess
            ? Ok(new ApiResponse<RoleDto>(true, result.Value))
            : Problem(statusCode: result.Error.StatusCode, title: result.Error.Code, detail: result.Error.Message);
    }

    [HttpDelete("{id:guid}")]
    [RequirePermission(Permissions.RolesManage)]
    public async Task<IActionResult> Delete(Guid id, CancellationToken ct)
    {
        var result = await roleService.DeleteRoleAsync(id, ct);
        return result.IsSuccess
            ? Ok(new ApiResponse<object>(true, null, "Role deleted."))
            : Problem(statusCode: result.Error.StatusCode, title: result.Error.Code, detail: result.Error.Message);
    }

    [HttpPut("{id:guid}/permissions")]
    [RequirePermission(Permissions.RolesManage)]
    public async Task<IActionResult> AssignPermissions(
        Guid id,
        [FromBody] AssignPermissionsRequest request,
        CancellationToken ct)
    {
        var result = await roleService.AssignPermissionsAsync(id, request, ct);
        return result.IsSuccess
            ? Ok(new ApiResponse<RoleDto>(true, result.Value))
            : Problem(statusCode: result.Error.StatusCode, title: result.Error.Code, detail: result.Error.Message);
    }
}

[ApiController]
[Route("api/identity/permissions")]
[Authorize]
public sealed class PermissionsController(IPermissionService permissionService) : ControllerBase
{
    [HttpGet]
    [RequirePermission(Permissions.RolesRead)]
    public async Task<IActionResult> GetAll(CancellationToken ct)
    {
        var list = await permissionService.GetAllPermissionsAsync(ct);
        return Ok(new ApiResponse<IReadOnlyList<PermissionDto>>(true, list));
    }
}

[ApiController]
[Route("api/identity/password")]
[Authorize]
public sealed class PasswordController(
    IPasswordService passwordService,
    ICurrentUserService currentUser,
    IValidator<ChangePasswordRequest> changeValidator) : ControllerBase
{
    [HttpPost("change")]
    public async Task<IActionResult> Change([FromBody] ChangePasswordRequest request, CancellationToken ct)
    {
        if (currentUser.UserId is null) return Unauthorized();
        var validation = await changeValidator.ValidateAsync(request, ct);
        if (!validation.IsValid)
            return ValidationProblem(new ValidationProblemDetails(validation.ToDictionary()));

        var res = await passwordService.ChangePasswordAsync(currentUser.UserId.Value, request, ct);
        return res.IsSuccess
            ? Ok(new ApiResponse<object>(true, null, "Password changed successfully."))
            : Problem(statusCode: res.Error.StatusCode, title: res.Error.Code, detail: res.Error.Message);
    }

    [HttpPost("complete-first-login")]
    public async Task<IActionResult> CompleteFirstLogin([FromBody] CompleteFirstLoginRequest request, CancellationToken ct)
    {
        if (currentUser.UserId is null) return Unauthorized();
        var res = await passwordService.CompleteFirstLoginPasswordChangeAsync(currentUser.UserId.Value, request, ct);
        return res.IsSuccess
            ? Ok(new ApiResponse<object>(true, null, "First-login password updated."))
            : Problem(statusCode: res.Error.StatusCode, title: res.Error.Code, detail: res.Error.Message);
    }

    [HttpPost("reset")]
    [RequirePermission(Permissions.UsersManage)]
    public async Task<IActionResult> Reset([FromBody] ResetPasswordRequest request, CancellationToken ct)
    {
        var res = await passwordService.ResetPasswordAsync(request, ct);
        return res.IsSuccess
            ? Ok(new ApiResponse<object>(true, null, "Temporary password set."))
            : Problem(statusCode: res.Error.StatusCode, title: res.Error.Code, detail: res.Error.Message);
    }
}

[ApiController]
[Route("api/identity/sessions")]
[Authorize]
public sealed class SessionsController(
    ISessionService sessionService,
    ICurrentUserService currentUser) : ControllerBase
{
    [HttpGet("mine")]
    public async Task<IActionResult> GetMySessions(CancellationToken ct)
    {
        if (currentUser.UserId is null) return Unauthorized();
        var sessions = await sessionService.GetUserSessionsAsync(currentUser.UserId.Value, ct);
        return Ok(new ApiResponse<IReadOnlyList<SessionDto>>(true, sessions));
    }

    [HttpPost("{sessionId:guid}/revoke")]
    public async Task<IActionResult> Revoke(Guid sessionId, CancellationToken ct)
    {
        if (currentUser.UserId is null) return Unauthorized();
        var res = await sessionService.RevokeSessionAsync(currentUser.UserId.Value, sessionId, ct);
        return res.IsSuccess
            ? Ok(new ApiResponse<object>(true, null, "Session revoked."))
            : Problem(statusCode: res.Error.StatusCode, title: res.Error.Code, detail: res.Error.Message);
    }
}

[ApiController]
[Route("api/identity/security")]
[Authorize]
public sealed class SecurityController(
    IdentityDbContext db,
    ICurrentUserService currentUser) : ControllerBase
{
    [HttpGet("login-history")]
    [RequirePermission(Permissions.SecurityRead)]
    public async Task<IActionResult> GetLoginHistory(CancellationToken ct)
    {
        var query = db.LoginHistories.AsNoTracking();
        if (!currentUser.IsSuperAdmin)
        {
            if (!currentUser.TenantId.HasValue) return Forbid();
            query = query.Where(l => l.TenantId == currentUser.TenantId.Value);
        }

        var items = await query
            .OrderByDescending(l => l.OccurredAtUtc)
            .Take(100)
            .Select(l => new LoginHistoryDto(l.Id, l.UserId, l.AttemptedEmail, l.Succeeded, l.FailureReason, l.IpAddress, l.OccurredAtUtc))
            .ToListAsync(ct);

        return Ok(new ApiResponse<IReadOnlyList<LoginHistoryDto>>(true, items));
    }

    [HttpGet("events")]
    [RequirePermission(Permissions.SecurityRead)]
    public async Task<IActionResult> GetSecurityEvents(CancellationToken ct)
    {
        var query = db.SecurityEvents.AsNoTracking();
        if (!currentUser.IsSuperAdmin)
        {
            if (!currentUser.TenantId.HasValue) return Forbid();
            query = query.Where(e => e.TenantId == currentUser.TenantId.Value);
        }

        var items = await query
            .OrderByDescending(e => e.OccurredAtUtc)
            .Take(100)
            .Select(e => new SecurityEventDto(e.Id, e.UserId, e.TenantId, e.EventType.ToString(), e.Description, e.IpAddress, e.OccurredAtUtc))
            .ToListAsync(ct);

        return Ok(new ApiResponse<IReadOnlyList<SecurityEventDto>>(true, items));
    }
}
