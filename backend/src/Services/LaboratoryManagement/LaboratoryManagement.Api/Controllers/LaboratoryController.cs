using eClinic.LaboratoryManagement.Application;
using eClinic.LaboratoryManagement.Contracts;
using eClinic.ServiceDefaults;
using eClinic.SharedContracts.Authorization;
using eClinic.SharedContracts.Tenancy;
using FluentValidation;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace eClinic.LaboratoryManagement.Api.Controllers;

[ApiController]
[Route("api/laboratory")]
[Authorize]
[RequireTenantScope(TenantType.Pharmacy)]
public sealed class LaboratoryController(ILaboratoryService labService) : ControllerBase
{
    [HttpGet("patients")]
    [RequirePermission(Permissions.LaboratoryRead)]
    public async Task<IActionResult> GetPatients(
        [FromQuery] string? search,
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 50,
        CancellationToken ct = default)
    {
        var res = await labService.GetPatientsAsync(search, page, pageSize, ct);
        return res.IsSuccess ? Ok(new ApiResponse<PagedResponse<LabPatientDto>>(true, res.Value)) : res.ToActionResult();
    }

    [HttpPost("patients")]
    [RequirePermission(Permissions.LaboratoryManage)]
    public async Task<IActionResult> CreatePatient(
        [FromBody] CreateLabPatientRequest request,
        [FromServices] IValidator<CreateLabPatientRequest> validator,
        CancellationToken ct)
    {
        var validation = await validator.ValidateAsync(request, ct);
        if (!validation.IsValid)
            return ValidationProblem(new ValidationProblemDetails(validation.ToDictionary()));

        var res = await labService.CreatePatientAsync(request, ct);
        return res.IsSuccess ? Ok(new ApiResponse<LabPatientDto>(true, res.Value, "Patient registered.")) : res.ToActionResult();
    }

    [HttpDelete("patients/{patientId:guid}")]
    [RequirePermission(Permissions.LaboratoryManage)]
    public async Task<IActionResult> DeletePatient(Guid patientId, CancellationToken ct)
    {
        var res = await labService.DeletePatientAsync(patientId, ct);
        return res.ToActionResult("Patient archived.");
    }

    [HttpGet("tests")]
    [RequirePermission(Permissions.LaboratoryRead)]
    public async Task<IActionResult> GetTests(
        [FromQuery] string? status,
        [FromQuery] string? search,
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 50,
        CancellationToken ct = default)
    {
        var res = await labService.GetTestsAsync(status, search, page, pageSize, ct);
        return res.IsSuccess ? Ok(new ApiResponse<PagedResponse<LabTestDto>>(true, res.Value)) : res.ToActionResult();
    }

    [HttpPost("tests")]
    [RequirePermission(Permissions.LaboratoryManage)]
    public async Task<IActionResult> RegisterTest(
        [FromBody] CreateLabTestRequest request,
        [FromServices] IValidator<CreateLabTestRequest> validator,
        CancellationToken ct)
    {
        var validation = await validator.ValidateAsync(request, ct);
        if (!validation.IsValid)
            return ValidationProblem(new ValidationProblemDetails(validation.ToDictionary()));

        var res = await labService.RegisterTestAsync(request, ct);
        return res.IsSuccess ? Ok(new ApiResponse<LabTestDto>(true, res.Value, "Lab test registered.")) : res.ToActionResult();
    }

    [HttpPost("tests/{testId:guid}/results")]
    [RequirePermission(Permissions.LaboratoryManage)]
    public async Task<IActionResult> RecordResults(
        Guid testId,
        [FromBody] RecordLabResultsRequest request,
        [FromServices] IValidator<RecordLabResultsRequest> validator,
        CancellationToken ct)
    {
        var validation = await validator.ValidateAsync(request, ct);
        if (!validation.IsValid)
            return ValidationProblem(new ValidationProblemDetails(validation.ToDictionary()));

        var res = await labService.RecordResultsAsync(testId, request, ct);
        return res.IsSuccess ? Ok(new ApiResponse<LabTestDto>(true, res.Value, "Results recorded.")) : res.ToActionResult();
    }

    [HttpPost("tests/{testId:guid}/generate-report")]
    [HttpGet("tests/{testId:guid}/report")]
    [RequirePermission(Permissions.LaboratoryRead)]
    public async Task<IActionResult> GenerateAndPreviewReport(Guid testId, CancellationToken ct)
    {
        var res = await labService.GenerateAndPreviewReportAsync(testId, ct);
        return res.IsSuccess ? Ok(new ApiResponse<LabReportPreviewDto>(true, res.Value)) : res.ToActionResult();
    }

    [HttpPost("tests/{testId:guid}/share-whatsapp")]
    [RequirePermission(Permissions.LaboratoryManage)]
    public async Task<IActionResult> ShareWhatsApp(
        Guid testId,
        [FromBody] ShareLabReportWhatsAppRequest? request,
        CancellationToken ct)
    {
        var res = await labService.ShareViaWhatsAppAsync(testId, request, ct);
        return res.IsSuccess ? Ok(new ApiResponse<LabTestDto>(true, res.Value, "Lab report shared via WhatsApp workflow.")) : res.ToActionResult();
    }
}
