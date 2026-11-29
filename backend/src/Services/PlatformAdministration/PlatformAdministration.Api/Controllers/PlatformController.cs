using System.Security.Claims;
using eClinic.PlatformAdministration.Application;
using eClinic.PlatformAdministration.Contracts;
using eClinic.ServiceDefaults;
using eClinic.SharedContracts.Authorization;
using eClinic.SharedContracts.Tenancy;
using FluentValidation;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace eClinic.PlatformAdministration.Api.Controllers;

[ApiController]
[Route("api/platform")]
public sealed class PlatformController(IPlatformApplicationService platformService) : ControllerBase
{
    [HttpPost("applications")]
    [AllowAnonymous]
    public async Task<IActionResult> SubmitApplication(
        [FromBody] SubmitBusinessApplicationRequest request,
        [FromServices] IValidator<SubmitBusinessApplicationRequest> validator,
        CancellationToken ct)
    {
        var validation = await validator.ValidateAsync(request, ct);
        if (!validation.IsValid)
            return ValidationProblem(new ValidationProblemDetails(validation.ToDictionary()));

        var res = await platformService.SubmitAsync(request, ct);
        return res.IsSuccess
            ? CreatedAtAction(nameof(GetPublicStatus), new { referenceNumber = res.Value.ReferenceNumber }, new ApiResponse<BusinessApplicationDto>(true, res.Value, "Application submitted."))
            : res.ToActionResult();
    }

    [HttpGet("applications/status")]
    [AllowAnonymous]
    public async Task<IActionResult> GetPublicStatus([FromQuery] string referenceNumber, CancellationToken ct)
    {
        var res = await platformService.GetPublicStatusAsync(referenceNumber, ct);
        return res.IsSuccess
            ? Ok(new ApiResponse<PublicApplicationStatusDto>(true, res.Value))
            : res.ToActionResult();
    }

    [HttpGet("applications")]
    [RequirePlatformScope]
    [RequirePermission(Permissions.ApplicationsReview)]
    public async Task<IActionResult> ListApplications(
        [FromQuery] string? status,
        [FromQuery] TenantType? businessType,
        [FromQuery] string? search,
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 20,
        CancellationToken ct = default)
    {
        var res = await platformService.ListAsync(status, businessType, search, page, pageSize, ct);
        return res.IsSuccess
            ? Ok(new ApiResponse<PagedResponse<BusinessApplicationDto>>(true, res.Value))
            : res.ToActionResult();
    }

    [HttpGet("applications/{id:guid}")]
    [RequirePlatformScope]
    [RequirePermission(Permissions.ApplicationsReview)]
    public async Task<IActionResult> GetApplicationById(Guid id, CancellationToken ct)
    {
        var res = await platformService.GetByIdAsync(id, ct);
        return res.IsSuccess
            ? Ok(new ApiResponse<BusinessApplicationDto>(true, res.Value))
            : res.ToActionResult();
    }

    [HttpPost("applications/{id:guid}/review")]
    [RequirePlatformScope]
    [RequirePermission(Permissions.ApplicationsReview)]
    public async Task<IActionResult> MarkUnderReview(Guid id, CancellationToken ct)
    {
        var res = await platformService.MarkUnderReviewAsync(id, GetActorUserId(), ct);
        return res.IsSuccess
            ? Ok(new ApiResponse<BusinessApplicationDto>(true, res.Value))
            : res.ToActionResult();
    }

    [HttpPost("applications/{id:guid}/approve")]
    [RequirePlatformScope]
    [RequirePermission(Permissions.ApplicationsReview)]
    public async Task<IActionResult> Approve(Guid id, CancellationToken ct)
    {
        var res = await platformService.ApproveAndProvisionAsync(id, GetActorUserId(), ct);
        return res.IsSuccess
            ? Ok(new ApiResponse<ApproveApplicationResultDto>(true, res.Value, "Application approved and tenant provisioned."))
            : res.ToActionResult();
    }

    [HttpPost("applications/{id:guid}/reject")]
    [RequirePlatformScope]
    [RequirePermission(Permissions.ApplicationsReview)]
    public async Task<IActionResult> Reject(
        Guid id,
        [FromBody] RejectApplicationRequest request,
        [FromServices] IValidator<RejectApplicationRequest> validator,
        CancellationToken ct)
    {
        var validation = await validator.ValidateAsync(request, ct);
        if (!validation.IsValid)
            return ValidationProblem(new ValidationProblemDetails(validation.ToDictionary()));

        var res = await platformService.RejectAsync(id, request, GetActorUserId(), ct);
        return res.IsSuccess
            ? Ok(new ApiResponse<BusinessApplicationDto>(true, res.Value, "Application rejected."))
            : res.ToActionResult();
    }

    [HttpGet("dashboard")]
    [RequirePlatformScope]
    [RequirePermission(Permissions.PlatformDashboardRead)]
    public async Task<IActionResult> GetDashboard(CancellationToken ct)
    {
        var res = await platformService.GetDashboardAsync(ct);
        return res.IsSuccess
            ? Ok(new ApiResponse<PlatformDashboardDto>(true, res.Value))
            : res.ToActionResult();
    }

    [HttpGet("settings")]
    [RequirePlatformScope]
    [RequirePermission(Permissions.PlatformConfigManage)]
    public async Task<IActionResult> GetSettings(CancellationToken ct)
    {
        var res = await platformService.GetSettingsAsync(ct);
        return res.IsSuccess
            ? Ok(new ApiResponse<PlatformSettingsDto>(true, res.Value))
            : res.ToActionResult();
    }

    [HttpPut("settings")]
    [RequirePlatformScope]
    [RequirePermission(Permissions.PlatformConfigManage)]
    public async Task<IActionResult> UpdateSettings([FromBody] UpdatePlatformSettingsRequest request, CancellationToken ct)
    {
        var res = await platformService.UpdateSettingsAsync(request, ct);
        return res.IsSuccess
            ? Ok(new ApiResponse<PlatformSettingsDto>(true, res.Value, "Platform settings updated."))
            : res.ToActionResult();
    }

    private Guid GetActorUserId()
    {
        var raw = User.FindFirstValue(ClaimTypes.NameIdentifier);
        return Guid.TryParse(raw, out var id) ? id : Guid.Empty;
    }
}
