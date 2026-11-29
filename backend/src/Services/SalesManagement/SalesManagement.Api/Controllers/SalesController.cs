using eClinic.SalesManagement.Application;
using eClinic.SalesManagement.Contracts;
using eClinic.ServiceDefaults;
using eClinic.SharedContracts.Authorization;
using eClinic.SharedContracts.Tenancy;
using FluentValidation;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace eClinic.SalesManagement.Api.Controllers;

[ApiController]
[Route("api/sales")]
[Authorize]
[RequireTenantScope]
public sealed class SalesController(ISalesService salesService) : ControllerBase
{
    [HttpGet]
    [RequirePermission(Permissions.SalesRead)]
    public async Task<IActionResult> GetAll(
        [FromQuery] string? paymentStatus,
        [FromQuery] string? search,
        [FromQuery] DateTime? fromUtc,
        [FromQuery] DateTime? toUtc,
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 50,
        CancellationToken ct = default)
    {
        var res = await salesService.GetSalesAsync(paymentStatus, search, fromUtc, toUtc, page, pageSize, ct);
        return res.IsSuccess ? Ok(new ApiResponse<PagedResponse<SaleInvoiceDto>>(true, res.Value)) : res.ToActionResult();
    }

    [HttpGet("{id:guid}")]
    [RequirePermission(Permissions.SalesRead)]
    public async Task<IActionResult> GetById(Guid id, CancellationToken ct)
    {
        var res = await salesService.GetByIdAsync(id, ct);
        return res.IsSuccess ? Ok(new ApiResponse<SaleInvoiceDto>(true, res.Value)) : res.ToActionResult();
    }

    [HttpGet("{id:guid}/receipt")]
    [RequirePermission(Permissions.SalesRead)]
    public async Task<IActionResult> GetReceipt(Guid id, CancellationToken ct)
    {
        var res = await salesService.GetReceiptAsync(id, ct);
        return res.IsSuccess ? Ok(new ApiResponse<SaleReceiptDto>(true, res.Value)) : res.ToActionResult();
    }

    [HttpPost]
    [RequirePermission(Permissions.SalesCreate)]
    public async Task<IActionResult> Create(
        [FromBody] CreateSaleRequest request,
        [FromServices] IValidator<CreateSaleRequest> validator,
        CancellationToken ct)
    {
        var validation = await validator.ValidateAsync(request, ct);
        if (!validation.IsValid)
            return ValidationProblem(new ValidationProblemDetails(validation.ToDictionary()));

        var res = await salesService.CreateSaleAsync(request, ct);
        return res.IsSuccess
            ? CreatedAtAction(nameof(GetById), new { id = res.Value.Id }, new ApiResponse<SaleInvoiceDto>(true, res.Value, "Sale completed."))
            : res.ToActionResult();
    }

    [HttpPost("{id:guid}/payments")]
    [RequirePermission(Permissions.SalesManage)]
    public async Task<IActionResult> RecordPayment(Guid id, [FromBody] RecordSalePaymentRequest request, CancellationToken ct)
    {
        var res = await salesService.RecordPaymentAsync(id, request, ct);
        return res.IsSuccess ? Ok(new ApiResponse<SaleInvoiceDto>(true, res.Value, "Payment recorded.")) : res.ToActionResult();
    }

    [HttpPost("{id:guid}/void")]
    [RequirePermission(Permissions.SalesManage)]
    public async Task<IActionResult> VoidSale(Guid id, CancellationToken ct)
    {
        var res = await salesService.VoidSaleAsync(id, ct);
        return res.IsSuccess ? Ok(new ApiResponse<SaleInvoiceDto>(true, res.Value, "Sale voided and stock restored.")) : res.ToActionResult();
    }
}
