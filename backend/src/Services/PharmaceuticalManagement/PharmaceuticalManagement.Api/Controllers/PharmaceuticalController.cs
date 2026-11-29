using eClinic.PharmaceuticalManagement.Application;
using eClinic.PharmaceuticalManagement.Contracts;
using eClinic.ServiceDefaults;
using eClinic.SharedContracts.Tenancy;
using FluentValidation;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace eClinic.PharmaceuticalManagement.Api.Controllers;

[ApiController]
[Route("api/pharmaceutical")]
[Authorize]
[RequireTenantScope(TenantType.Pharmaceutical)]
public sealed class PharmaceuticalController(IPharmaceuticalManagementService pharmaService) : ControllerBase
{
    [HttpGet("profile")]
    public async Task<IActionResult> GetProfile(CancellationToken ct)
    {
        var res = await pharmaService.GetOrCreateProfileAsync(ct);
        return res.IsSuccess ? Ok(new ApiResponse<PharmaceuticalProfileDto>(true, res.Value)) : res.ToActionResult();
    }

    [HttpPut("profile")]
    public async Task<IActionResult> UpdateProfile(
        [FromBody] UpsertPharmaceuticalProfileRequest request,
        [FromServices] IValidator<UpsertPharmaceuticalProfileRequest> validator,
        CancellationToken ct)
    {
        var validation = await validator.ValidateAsync(request, ct);
        if (!validation.IsValid)
            return ValidationProblem(new ValidationProblemDetails(validation.ToDictionary()));

        var res = await pharmaService.UpdateProfileAsync(request, ct);
        return res.IsSuccess ? Ok(new ApiResponse<PharmaceuticalProfileDto>(true, res.Value, "Pharmaceutical profile updated.")) : res.ToActionResult();
    }

    [HttpGet("warehouse-zones")]
    public async Task<IActionResult> GetZones(CancellationToken ct)
    {
        var res = await pharmaService.GetZonesAsync(ct);
        return res.IsSuccess ? Ok(new ApiResponse<IReadOnlyList<WarehouseZoneDto>>(true, res.Value)) : res.ToActionResult();
    }

    [HttpPost("warehouse-zones")]
    public async Task<IActionResult> CreateZone(
        [FromBody] CreateWarehouseZoneRequest request,
        [FromServices] IValidator<CreateWarehouseZoneRequest> validator,
        CancellationToken ct)
    {
        var validation = await validator.ValidateAsync(request, ct);
        if (!validation.IsValid)
            return ValidationProblem(new ValidationProblemDetails(validation.ToDictionary()));

        var res = await pharmaService.CreateZoneAsync(request, ct);
        return res.IsSuccess ? Ok(new ApiResponse<WarehouseZoneDto>(true, res.Value, "Warehouse zone created.")) : res.ToActionResult();
    }

    [HttpPut("warehouse-zones/{zoneId:guid}")]
    public async Task<IActionResult> UpdateZone(Guid zoneId, [FromBody] UpdateWarehouseZoneRequest request, CancellationToken ct)
    {
        var res = await pharmaService.UpdateZoneAsync(zoneId, request, ct);
        return res.IsSuccess ? Ok(new ApiResponse<WarehouseZoneDto>(true, res.Value, "Warehouse zone updated.")) : res.ToActionResult();
    }

    [HttpDelete("warehouse-zones/{zoneId:guid}")]
    public async Task<IActionResult> DeleteZone(Guid zoneId, CancellationToken ct)
    {
        var res = await pharmaService.DeleteZoneAsync(zoneId, ct);
        return res.ToActionResult("Warehouse zone deleted.");
    }
}
