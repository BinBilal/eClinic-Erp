using eClinic.PharmacyManagement.Application;
using eClinic.PharmacyManagement.Contracts;
using eClinic.ServiceDefaults;
using eClinic.SharedContracts.Tenancy;
using FluentValidation;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace eClinic.PharmacyManagement.Api.Controllers;

[ApiController]
[Route("api/pharmacy")]
[Authorize]
[RequireTenantScope(TenantType.Pharmacy)]
public sealed class PharmacyController(IPharmacyManagementService pharmacyService) : ControllerBase
{
    [HttpGet("profile")]
    public async Task<IActionResult> GetProfile(CancellationToken ct)
    {
        var res = await pharmacyService.GetOrCreateProfileAsync(ct);
        return res.IsSuccess ? Ok(new ApiResponse<PharmacyProfileDto>(true, res.Value)) : res.ToActionResult();
    }

    [HttpPut("profile")]
    public async Task<IActionResult> UpdateProfile(
        [FromBody] UpsertPharmacyProfileRequest request,
        [FromServices] IValidator<UpsertPharmacyProfileRequest> validator,
        CancellationToken ct)
    {
        var validation = await validator.ValidateAsync(request, ct);
        if (!validation.IsValid)
            return ValidationProblem(new ValidationProblemDetails(validation.ToDictionary()));

        var res = await pharmacyService.UpdateProfileAsync(request, ct);
        return res.IsSuccess ? Ok(new ApiResponse<PharmacyProfileDto>(true, res.Value, "Pharmacy profile updated.")) : res.ToActionResult();
    }

    [HttpGet("branches")]
    public async Task<IActionResult> GetBranches(CancellationToken ct)
    {
        var res = await pharmacyService.GetBranchesAsync(ct);
        return res.IsSuccess ? Ok(new ApiResponse<IReadOnlyList<PharmacyBranchDto>>(true, res.Value)) : res.ToActionResult();
    }

    [HttpPost("branches")]
    public async Task<IActionResult> CreateBranch(
        [FromBody] CreatePharmacyBranchRequest request,
        [FromServices] IValidator<CreatePharmacyBranchRequest> validator,
        CancellationToken ct)
    {
        var validation = await validator.ValidateAsync(request, ct);
        if (!validation.IsValid)
            return ValidationProblem(new ValidationProblemDetails(validation.ToDictionary()));

        var res = await pharmacyService.CreateBranchAsync(request, ct);
        return res.IsSuccess ? Ok(new ApiResponse<PharmacyBranchDto>(true, res.Value, "Branch created.")) : res.ToActionResult();
    }

    [HttpPut("branches/{branchId:guid}")]
    public async Task<IActionResult> UpdateBranch(Guid branchId, [FromBody] UpdatePharmacyBranchRequest request, CancellationToken ct)
    {
        var res = await pharmacyService.UpdateBranchAsync(branchId, request, ct);
        return res.IsSuccess ? Ok(new ApiResponse<PharmacyBranchDto>(true, res.Value, "Branch updated.")) : res.ToActionResult();
    }

    [HttpDelete("branches/{branchId:guid}")]
    public async Task<IActionResult> DeleteBranch(Guid branchId, CancellationToken ct)
    {
        var res = await pharmacyService.DeleteBranchAsync(branchId, ct);
        return res.ToActionResult("Branch deleted.");
    }
}
