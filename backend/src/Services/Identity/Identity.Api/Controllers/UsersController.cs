using eClinic.Identity.Application.Abstractions;
using eClinic.Identity.Contracts.Requests;
using eClinic.Identity.Contracts.Responses;
using eClinic.ServiceDefaults;
using eClinic.SharedContracts.Authorization;
using eClinic.SharedContracts.Tenancy;
using FluentValidation;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace eClinic.Identity.Api.Controllers;

[ApiController]
[Route("api/identity/users")]
[Authorize]
public sealed class UsersController(
    IUserService userService,
    ICurrentUserService currentUser,
    IValidator<CreateUserRequest> createValidator) : ControllerBase
{
    [HttpGet]
    [RequirePermission(Permissions.UsersRead)]
    public async Task<IActionResult> GetAll([FromQuery] Guid? tenantId, CancellationToken ct)
    {
        Guid? tenantScope = currentUser.IsSuperAdmin ? tenantId : currentUser.TenantId;
        if (!currentUser.IsSuperAdmin && tenantScope is null)
            return Forbid();

        var result = await userService.GetUsersAsync(tenantScope, ct);
        return result.IsSuccess
            ? Ok(new ApiResponse<IReadOnlyList<UserDto>>(true, result.Value))
            : result.ToActionResult();
    }

    [HttpGet("{id:guid}")]
    [RequirePermission(Permissions.UsersRead)]
    public async Task<IActionResult> GetById(Guid id, CancellationToken ct)
    {
        var result = await userService.GetUserByIdAsync(id, ct);
        if (result.IsFailure)
            return result.ToActionResult();

        if (!currentUser.IsSuperAdmin && result.Value.TenantId != currentUser.TenantId)
            return Forbid();

        return Ok(new ApiResponse<UserDto>(true, result.Value));
    }

    [HttpPost]
    [RequirePermission(Permissions.UsersManage)]
    public async Task<IActionResult> Create([FromBody] CreateUserRequest request, CancellationToken ct)
    {
        var validation = await createValidator.ValidateAsync(request, ct);
        if (!validation.IsValid)
            return ValidationProblem(new ValidationProblemDetails(validation.ToDictionary()));

        var effectiveRequest = currentUser.IsSuperAdmin
            ? request
            : request with { TenantId = currentUser.TenantId };

        var result = await userService.CreateUserAsync(effectiveRequest, ct);
        return result.IsSuccess
            ? CreatedAtAction(nameof(GetById), new { id = result.Value.Id }, new ApiResponse<UserDto>(true, result.Value))
            : result.ToActionResult();
    }

    [HttpPost("/api/identity/internal/provision-admin")]
    [AllowAnonymous]
    [RequireInternalServiceKey]
    public async Task<IActionResult> ProvisionTenantAdminInternal(
        [FromBody] CreateUserRequest request,
        CancellationToken ct)
    {
        var validation = await createValidator.ValidateAsync(request, ct);
        if (!validation.IsValid)
            return ValidationProblem(new ValidationProblemDetails(validation.ToDictionary()));

        var result = await userService.ProvisionTenantAdminInternalAsync(request, ct);
        return result.IsSuccess
            ? Ok(new ApiResponse<UserDto>(true, result.Value, "Tenant administrator provisioned."))
            : result.ToActionResult();
    }

    [HttpPut("{id:guid}")]
    [RequirePermission(Permissions.UsersManage)]
    public async Task<IActionResult> Update(Guid id, [FromBody] UpdateUserRequest request, CancellationToken ct)
    {
        var target = await userService.GetUserByIdAsync(id, ct);
        if (target.IsFailure)
            return target.ToActionResult();

        if (!currentUser.IsSuperAdmin && target.Value.TenantId != currentUser.TenantId)
            return Forbid();

        var result = await userService.UpdateUserAsync(id, request, ct);
        return result.IsSuccess
            ? Ok(new ApiResponse<UserDto>(true, result.Value))
            : result.ToActionResult();
    }

    [HttpPost("{id:guid}/activate")]
    [RequirePermission(Permissions.UsersManage)]
    public async Task<IActionResult> Activate(Guid id, CancellationToken ct)
    {
        var target = await userService.GetUserByIdAsync(id, ct);
        if (target.IsFailure)
            return target.ToActionResult();
        if (!currentUser.IsSuperAdmin && target.Value.TenantId != currentUser.TenantId)
            return Forbid();

        var res = await userService.SetActiveStateAsync(id, true, ct);
        return res.ToActionResult("User activated.");
    }

    [HttpPost("{id:guid}/deactivate")]
    [RequirePermission(Permissions.UsersManage)]
    public async Task<IActionResult> Deactivate(Guid id, CancellationToken ct)
    {
        var target = await userService.GetUserByIdAsync(id, ct);
        if (target.IsFailure)
            return target.ToActionResult();
        if (!currentUser.IsSuperAdmin && target.Value.TenantId != currentUser.TenantId)
            return Forbid();

        var res = await userService.SetActiveStateAsync(id, false, ct);
        return res.ToActionResult("User deactivated.");
    }

    [HttpPost("{id:guid}/roles")]
    [RequirePermission(Permissions.RolesManage)]
    public async Task<IActionResult> AssignRole(Guid id, [FromBody] AssignRoleRequest request, CancellationToken ct)
    {
        var target = await userService.GetUserByIdAsync(id, ct);
        if (target.IsFailure)
            return target.ToActionResult();
        if (!currentUser.IsSuperAdmin && target.Value.TenantId != currentUser.TenantId)
            return Forbid();

        var res = await userService.AssignRoleAsync(id, request.RoleName, ct);
        return res.ToActionResult("Role assigned.");
    }
}
