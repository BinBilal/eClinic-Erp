using eClinic.FinanceManagement.Application;
using eClinic.FinanceManagement.Contracts;
using eClinic.ServiceDefaults;
using eClinic.SharedContracts.Authorization;
using eClinic.SharedContracts.Tenancy;
using FluentValidation;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace eClinic.FinanceManagement.Api.Controllers;

[ApiController]
[Route("api/finance")]
[Authorize]
[RequireTenantScope]
public sealed class FinanceController(IFinanceService financeService) : ControllerBase
{
    [HttpGet("overview")]
    [RequirePermission(Permissions.FinanceRead)]
    public async Task<IActionResult> GetOverview([FromQuery] string period = "monthly", CancellationToken ct = default)
    {
        var res = await financeService.GetOverviewAsync(period, ct);
        return res.IsSuccess ? Ok(new ApiResponse<FinanceOverviewDto>(true, res.Value)) : res.ToActionResult();
    }

    [HttpGet("expenses")]
    [RequirePermission(Permissions.FinanceRead)]
    public async Task<IActionResult> GetExpenses(
        [FromQuery] string? category,
        [FromQuery] string? search,
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 50,
        CancellationToken ct = default)
    {
        var res = await financeService.GetExpensesAsync(category, search, page, pageSize, ct);
        return res.IsSuccess ? Ok(new ApiResponse<PagedResponse<ExpenseDto>>(true, res.Value)) : res.ToActionResult();
    }

    [HttpPost("expenses")]
    [RequirePermission(Permissions.FinanceManage)]
    public async Task<IActionResult> CreateExpense(
        [FromBody] CreateExpenseRequest request,
        [FromServices] IValidator<CreateExpenseRequest> validator,
        CancellationToken ct)
    {
        var validation = await validator.ValidateAsync(request, ct);
        if (!validation.IsValid)
            return ValidationProblem(new ValidationProblemDetails(validation.ToDictionary()));

        var res = await financeService.CreateExpenseAsync(request, ct);
        return res.IsSuccess ? Ok(new ApiResponse<ExpenseDto>(true, res.Value, "Expense recorded.")) : res.ToActionResult();
    }

    [HttpDelete("expenses/{id:guid}")]
    [RequirePermission(Permissions.FinanceManage)]
    public async Task<IActionResult> DeleteExpense(Guid id, CancellationToken ct)
    {
        var res = await financeService.DeleteExpenseAsync(id, ct);
        return res.ToActionResult("Expense deleted.");
    }

    [HttpGet("ledger")]
    [RequirePermission(Permissions.FinanceRead)]
    public async Task<IActionResult> GetLedger(
        [FromQuery] string? entryType,
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 50,
        CancellationToken ct = default)
    {
        var res = await financeService.GetLedgerAsync(entryType, page, pageSize, ct);
        return res.IsSuccess ? Ok(new ApiResponse<PagedResponse<LedgerEntryDto>>(true, res.Value)) : res.ToActionResult();
    }

    [HttpPost("payments")]
    [RequirePermission(Permissions.FinanceManage)]
    public async Task<IActionResult> RecordPayment(
        [FromBody] RecordPaymentRequest request,
        [FromServices] IValidator<RecordPaymentRequest> validator,
        CancellationToken ct)
    {
        var validation = await validator.ValidateAsync(request, ct);
        if (!validation.IsValid)
            return ValidationProblem(new ValidationProblemDetails(validation.ToDictionary()));

        var res = await financeService.RecordPaymentAsync(request, ct);
        return res.IsSuccess ? Ok(new ApiResponse<LedgerEntryDto>(true, res.Value, "Payment recorded.")) : res.ToActionResult();
    }

    [HttpPost("internal/record-sale")]
    [RequirePermission(Permissions.SalesCreate)]
    public async Task<IActionResult> RecordSaleInternal([FromBody] InternalSaleFinanceRequest request, CancellationToken ct)
    {
        var res = await financeService.RecordSaleAsync(request, ct);
        return res.ToActionResult("Sale finance entry recorded.");
    }

    [HttpPost("internal/record-purchase")]
    [RequirePermission(Permissions.PurchasingManage)]
    public async Task<IActionResult> RecordPurchaseInternal([FromBody] InternalPurchaseFinanceRequest request, CancellationToken ct)
    {
        var res = await financeService.RecordPurchaseAsync(request, ct);
        return res.ToActionResult("Purchase finance entry recorded.");
    }

    [HttpPost("internal/record-payment")]
    [RequirePermission(Permissions.SalesManage)]
    public async Task<IActionResult> RecordPaymentInternal([FromBody] RecordPaymentRequest request, CancellationToken ct)
    {
        var res = await financeService.RecordPaymentAsync(request, ct);
        return res.IsSuccess ? Ok(new ApiResponse<LedgerEntryDto>(true, res.Value, "Payment synced.")) : res.ToActionResult();
    }
}
