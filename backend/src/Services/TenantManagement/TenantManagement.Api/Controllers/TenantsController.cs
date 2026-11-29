using eClinic.ServiceDefaults;
using eClinic.SharedContracts.Authorization;
using eClinic.SharedContracts.Tenancy;
using eClinic.SharedKernel.Tenancy;
using eClinic.TenantManagement.Application;
using eClinic.TenantManagement.Contracts;
using FluentValidation;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace eClinic.TenantManagement.Api.Controllers;

[ApiController]
[Route("api/tenants")]
[Authorize]
public sealed class TenantsController(
    ITenantService tenantService,
    ITenantContext tenantContext) : ControllerBase
{
    [HttpGet]
    [RequirePermission(Permissions.TenantsRead)]
    public async Task<IActionResult> GetAll([FromQuery] TenantType? businessType, CancellationToken ct)
    {
        if (!tenantContext.IsSuperAdmin)
        {
            if (!tenantContext.HasTenant) return Forbid();
            var single = await tenantService.GetByIdAsync(tenantContext.EnsureTenantId(), ct);
            return single.IsSuccess
                ? Ok(new ApiResponse<IReadOnlyList<TenantResponse>>(true, [single.Value]))
                : single.ToActionResult();
        }

        var result = await tenantService.GetAllAsync(businessType, ct);
        return Ok(new ApiResponse<IReadOnlyList<TenantResponse>>(true, result.Value));
    }

    [HttpGet("me")]
    [RequireTenantScope]
    public async Task<IActionResult> GetMyTenant(CancellationToken ct)
    {
        var result = await tenantService.GetByIdAsync(tenantContext.EnsureTenantId(), ct);
        return result.IsSuccess
            ? Ok(new ApiResponse<TenantResponse>(true, result.Value))
            : result.ToActionResult();
    }

    [HttpGet("{tenantId:guid}")]
    [RequirePermission(Permissions.TenantsRead)]
    public async Task<IActionResult> GetById(Guid tenantId, CancellationToken ct)
    {
        if (!tenantContext.IsSuperAdmin && tenantContext.TenantId != tenantId)
            return Forbid();

        var result = await tenantService.GetByIdAsync(tenantId, ct);
        return result.IsSuccess
            ? Ok(new ApiResponse<TenantResponse>(true, result.Value))
            : result.ToActionResult();
    }

    [HttpPost]
    [RequirePlatformScope]
    [RequirePermission(Permissions.TenantsManage)]
    public async Task<IActionResult> Create(
        [FromBody] CreateTenantRequest request,
        [FromServices] IValidator<CreateTenantRequest> validator,
        CancellationToken ct)
    {
        var validation = await validator.ValidateAsync(request, ct);
        if (!validation.IsValid)
            return ValidationProblem(new ValidationProblemDetails(validation.ToDictionary()));

        var result = await tenantService.CreateAsync(request, ct);
        return result.IsSuccess
            ? CreatedAtAction(nameof(GetById), new { tenantId = result.Value.Id }, new ApiResponse<TenantResponse>(true, result.Value))
            : result.ToActionResult();
    }

    [HttpPost("internal/provision")]
    [AllowAnonymous]
    [RequireInternalServiceKey]
    public async Task<IActionResult> ProvisionInternal(
        [FromBody] CreateTenantRequest request,
        [FromServices] IValidator<CreateTenantRequest> validator,
        CancellationToken ct)
    {
        var validation = await validator.ValidateAsync(request, ct);
        if (!validation.IsValid)
            return ValidationProblem(new ValidationProblemDetails(validation.ToDictionary()));

        var result = await tenantService.CreateAsync(request, ct);
        return result.IsSuccess
            ? Ok(new ApiResponse<TenantResponse>(true, result.Value, "Tenant provisioned."))
            : result.ToActionResult();
    }

    [HttpPut("{tenantId:guid}")]
    [RequirePermission(Permissions.TenantsManage)]
    public async Task<IActionResult> Update(Guid tenantId, [FromBody] UpdateTenantRequest request, CancellationToken ct)
    {
        if (!tenantContext.IsSuperAdmin && tenantContext.TenantId != tenantId)
            return Forbid();

        var result = await tenantService.UpdateAsync(tenantId, request, ct);
        return result.IsSuccess
            ? Ok(new ApiResponse<TenantResponse>(true, result.Value))
            : result.ToActionResult();
    }

    [HttpPatch("{tenantId:guid}/status")]
    [RequirePlatformScope]
    [RequirePermission(Permissions.TenantsManage)]
    public async Task<IActionResult> UpdateStatus(
        Guid tenantId,
        [FromBody] UpdateTenantStatusRequest request,
        CancellationToken ct)
    {
        var result = await tenantService.SetStatusAsync(tenantId, request.Status, ct);
        return result.IsSuccess
            ? Ok(new ApiResponse<TenantResponse>(true, result.Value))
            : result.ToActionResult();
    }

    [HttpPost("{tenantId:guid}/memberships")]
    [RequirePermission(Permissions.TenantsManage)]
    public async Task<IActionResult> AddMembership(
        Guid tenantId,
        [FromBody] AddTenantMemberRequest request,
        CancellationToken ct)
    {
        if (!tenantContext.IsSuperAdmin && tenantContext.TenantId != tenantId)
            return Forbid();

        var res = await tenantService.AddMembershipAsync(tenantId, request, ct);
        return res.ToActionResult("Membership registered.");
    }

    [HttpPost("internal/{tenantId:guid}/memberships")]
    [AllowAnonymous]
    [RequireInternalServiceKey]
    public async Task<IActionResult> AddMembershipInternal(
        Guid tenantId,
        [FromBody] AddTenantMemberRequest request,
        CancellationToken ct)
    {
        var res = await tenantService.AddMembershipAsync(tenantId, request, ct);
        return res.ToActionResult("Membership registered.");
    }

    [HttpGet("{tenantId:guid}/memberships/{userId:guid}/validate")]
    public async Task<IActionResult> ValidateMembership(Guid tenantId, Guid userId, CancellationToken ct)
    {
        if (!tenantContext.IsSuperAdmin && tenantContext.TenantId != tenantId)
            return Forbid();

        var res = await tenantService.ValidateUserMembershipAsync(tenantId, userId, ct);
        return res.IsSuccess
            ? Ok(new ApiResponse<TenantMembershipValidationResponse>(true, res.Value))
            : res.ToActionResult();
    }
}
