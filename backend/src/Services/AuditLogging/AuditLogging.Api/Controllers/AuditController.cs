using eClinic.AuditLogging.Application;
using eClinic.AuditLogging.Contracts;
using eClinic.ServiceDefaults;
using eClinic.SharedContracts.Authorization;
using eClinic.SharedContracts.Events;
using eClinic.SharedContracts.Tenancy;
using FluentValidation;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace eClinic.AuditLogging.Api.Controllers;

[ApiController]
[Route("api/audit")]
[Authorize]
public sealed class AuditController(IAuditService auditService) : ControllerBase
{
    [HttpGet]
    [RequirePermission(Permissions.AuditRead)]
    public async Task<IActionResult> GetLogs(
        [FromQuery] string? module,
        [FromQuery] string? action,
        [FromQuery] string? search,
        [FromQuery] DateTime? fromUtc,
        [FromQuery] DateTime? toUtc,
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 50,
        CancellationToken ct = default)
    {
        var res = await auditService.GetLogsAsync(module, action, search, fromUtc, toUtc, page, pageSize, ct);
        return res.IsSuccess
            ? Ok(new ApiResponse<PagedResponse<AuditTrailEntryDto>>(true, res.Value))
            : res.ToActionResult();
    }

    [HttpGet("recent")]
    [RequirePermission(Permissions.AuditRead)]
    public async Task<IActionResult> GetRecentActions([FromQuery] int limit = 10, CancellationToken ct = default)
    {
        var res = await auditService.GetRecentActionsAsync(limit, ct);
        return res.IsSuccess
            ? Ok(new ApiResponse<IReadOnlyList<RecentActionDto>>(true, res.Value))
            : res.ToActionResult();
    }

    [HttpPost("internal")]
    [AllowAnonymous]
    [RequireInternalServiceKey]
    public async Task<IActionResult> RecordInternal(
        [FromBody] AuditEventMessage message,
        [FromServices] IValidator<AuditEventMessage> validator,
        CancellationToken ct)
    {
        var validation = await validator.ValidateAsync(message, ct);
        if (!validation.IsValid)
            return ValidationProblem(new ValidationProblemDetails(validation.ToDictionary()));

        var res = await auditService.RecordInternalAsync(message, ct);
        return res.IsSuccess
            ? Ok(new ApiResponse<AuditTrailEntryDto>(true, res.Value))
            : res.ToActionResult();
    }
}
