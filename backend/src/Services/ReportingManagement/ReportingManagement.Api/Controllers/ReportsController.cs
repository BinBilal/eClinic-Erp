using eClinic.ReportingManagement.Application;
using eClinic.ReportingManagement.Contracts;
using eClinic.ServiceDefaults;
using eClinic.SharedContracts.Authorization;
using eClinic.SharedContracts.Tenancy;
using FluentValidation;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace eClinic.ReportingManagement.Api.Controllers;

[ApiController]
[Route("api/reports")]
[Authorize]
public sealed class ReportsController(IReportingService reportingService) : ControllerBase
{
    [HttpGet("catalog")]
    [RequirePermission(Permissions.ReportsRead)]
    public async Task<IActionResult> GetCatalog(CancellationToken ct)
    {
        var res = await reportingService.GetCatalogAsync(ct);
        return res.IsSuccess
            ? Ok(new ApiResponse<IReadOnlyList<ReportDefinitionDto>>(true, res.Value))
            : res.ToActionResult();
    }

    [HttpGet("summary")]
    [RequirePermission(Permissions.ReportsRead)]
    public async Task<IActionResult> GetSummary([FromQuery] string period = "monthly", CancellationToken ct = default)
    {
        var res = await reportingService.GetSummaryAsync(period, ct);
        return res.IsSuccess
            ? Ok(new ApiResponse<ReportSummaryDto>(true, res.Value))
            : res.ToActionResult();
    }

    [HttpPost("execute")]
    [RequirePermission(Permissions.ReportsRead)]
    public async Task<IActionResult> Execute(
        [FromBody] ExecuteReportRequest request,
        [FromServices] IValidator<ExecuteReportRequest> validator,
        CancellationToken ct)
    {
        var validation = await validator.ValidateAsync(request, ct);
        if (!validation.IsValid)
            return ValidationProblem(new ValidationProblemDetails(validation.ToDictionary()));

        var res = await reportingService.ExecuteReportAsync(request, ct);
        return res.IsSuccess
            ? Ok(new ApiResponse<ReportSummaryDto>(true, res.Value, "Report generated."))
            : res.ToActionResult();
    }

    [HttpGet("executions")]
    [RequirePermission(Permissions.ReportsRead)]
    public async Task<IActionResult> GetExecutions(
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 50,
        CancellationToken ct = default)
    {
        var res = await reportingService.GetExecutionHistoryAsync(page, pageSize, ct);
        return res.IsSuccess
            ? Ok(new ApiResponse<PagedResponse<ReportExecutionLogDto>>(true, res.Value))
            : res.ToActionResult();
    }
}
