using eClinic.InventoryManagement.Application;
using eClinic.InventoryManagement.Contracts;
using eClinic.ServiceDefaults;
using eClinic.SharedContracts.Authorization;
using eClinic.SharedContracts.Tenancy;
using FluentValidation;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace eClinic.InventoryManagement.Api.Controllers;

[ApiController]
[Route("api/inventory")]
[Authorize]
[RequireTenantScope]
public sealed class InventoryController(IInventoryService inventoryService) : ControllerBase
{
    [HttpGet("stock")]
    [RequirePermission(Permissions.InventoryRead)]
    public async Task<IActionResult> GetStockSummary(
        [FromQuery] string? search,
        [FromQuery] bool lowStockOnly = false,
        CancellationToken ct = default)
    {
        var res = await inventoryService.GetStockSummaryAsync(search, lowStockOnly, ct);
        return res.IsSuccess ? Ok(new ApiResponse<IReadOnlyList<ProductStockSummaryDto>>(true, res.Value)) : res.ToActionResult();
    }

    [HttpGet("batches")]
    [RequirePermission(Permissions.InventoryRead)]
    public async Task<IActionResult> GetBatches(
        [FromQuery] Guid? productId,
        [FromQuery] int? expiringWithinDays,
        [FromQuery] bool expiredOnly = false,
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 50,
        CancellationToken ct = default)
    {
        var res = await inventoryService.GetBatchesAsync(productId, expiringWithinDays, expiredOnly, page, pageSize, ct);
        return res.IsSuccess ? Ok(new ApiResponse<PagedResponse<InventoryBatchDto>>(true, res.Value)) : res.ToActionResult();
    }

    [HttpPost("batches")]
    [RequirePermission(Permissions.InventoryManage)]
    public async Task<IActionResult> AddBatch(
        [FromBody] AddInventoryBatchRequest request,
        [FromServices] IValidator<AddInventoryBatchRequest> validator,
        CancellationToken ct)
    {
        var validation = await validator.ValidateAsync(request, ct);
        if (!validation.IsValid)
            return ValidationProblem(new ValidationProblemDetails(validation.ToDictionary()));

        var res = await inventoryService.AddBatchAsync(request, ct);
        return res.IsSuccess ? Ok(new ApiResponse<InventoryBatchDto>(true, res.Value, "Batch recorded.")) : res.ToActionResult();
    }

    [HttpPost("adjustments")]
    [RequirePermission(Permissions.InventoryManage)]
    public async Task<IActionResult> AdjustStock(
        [FromBody] AdjustStockRequest request,
        [FromServices] IValidator<AdjustStockRequest> validator,
        CancellationToken ct)
    {
        var validation = await validator.ValidateAsync(request, ct);
        if (!validation.IsValid)
            return ValidationProblem(new ValidationProblemDetails(validation.ToDictionary()));

        var res = await inventoryService.AdjustStockAsync(request, ct);
        return res.IsSuccess ? Ok(new ApiResponse<InventoryBatchDto>(true, res.Value, "Stock adjusted.")) : res.ToActionResult();
    }

    [HttpPost("deduct")]
    [RequirePermission(Permissions.SalesCreate)]
    public async Task<IActionResult> DeductFefo(
        [FromBody] DeductStockBatchRequest request,
        [FromServices] IValidator<DeductStockBatchRequest> validator,
        CancellationToken ct)
    {
        var validation = await validator.ValidateAsync(request, ct);
        if (!validation.IsValid)
            return ValidationProblem(new ValidationProblemDetails(validation.ToDictionary()));

        var res = await inventoryService.DeductStockFefoAsync(request, ct);
        return res.ToActionResult("Stock deducted (FEFO).");
    }

    [HttpPost("restore")]
    [RequirePermission(Permissions.SalesManage)]
    public async Task<IActionResult> Restore(
        [FromQuery] string referenceNumber,
        [FromBody] IReadOnlyList<DeductStockItemRequest> items,
        CancellationToken ct)
    {
        var res = await inventoryService.RestoreStockAsync(referenceNumber, items, ct);
        return res.ToActionResult("Stock restored.");
    }

    [HttpPost("receive")]
    [RequirePermission(Permissions.PurchasingManage)]
    public async Task<IActionResult> Receive([FromBody] ReceiveStockRequest request, CancellationToken ct)
    {
        var res = await inventoryService.ReceiveStockAsync(request, ct);
        return res.IsSuccess ? Ok(new ApiResponse<IReadOnlyList<InventoryBatchDto>>(true, res.Value, "Purchased stock received.")) : res.ToActionResult();
    }

    [HttpGet("movements")]
    [RequirePermission(Permissions.InventoryRead)]
    public async Task<IActionResult> GetMovements(
        [FromQuery] Guid? productId,
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 50,
        CancellationToken ct = default)
    {
        var res = await inventoryService.GetMovementsAsync(productId, page, pageSize, ct);
        return res.IsSuccess ? Ok(new ApiResponse<PagedResponse<StockMovementDto>>(true, res.Value)) : res.ToActionResult();
    }
}
