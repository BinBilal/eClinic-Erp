using eClinic.PurchasingManagement.Application;
using eClinic.PurchasingManagement.Contracts;
using eClinic.ServiceDefaults;
using eClinic.SharedContracts.Authorization;
using eClinic.SharedContracts.Tenancy;
using FluentValidation;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace eClinic.PurchasingManagement.Api.Controllers;

[ApiController]
[Route("api/purchasing")]
[Authorize]
[RequireTenantScope]
public sealed class PurchasingController(IPurchasingService purchasingService) : ControllerBase
{
    [HttpGet("suppliers")]
    [RequirePermission(Permissions.PurchasingRead)]
    public async Task<IActionResult> GetSuppliers(
        [FromQuery] string? search,
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 50,
        CancellationToken ct = default)
    {
        var res = await purchasingService.GetSuppliersAsync(search, page, pageSize, ct);
        return res.IsSuccess ? Ok(new ApiResponse<PagedResponse<SupplierDto>>(true, res.Value)) : res.ToActionResult();
    }

    [HttpPost("suppliers")]
    [RequirePermission(Permissions.PurchasingManage)]
    public async Task<IActionResult> CreateSupplier(
        [FromBody] CreateSupplierRequest request,
        [FromServices] IValidator<CreateSupplierRequest> validator,
        CancellationToken ct)
    {
        var validation = await validator.ValidateAsync(request, ct);
        if (!validation.IsValid)
            return ValidationProblem(new ValidationProblemDetails(validation.ToDictionary()));

        var res = await purchasingService.CreateSupplierAsync(request, ct);
        return res.IsSuccess ? Ok(new ApiResponse<SupplierDto>(true, res.Value, "Supplier created.")) : res.ToActionResult();
    }

    [HttpPut("suppliers/{id:guid}")]
    [RequirePermission(Permissions.PurchasingManage)]
    public async Task<IActionResult> UpdateSupplier(Guid id, [FromBody] UpdateSupplierRequest request, CancellationToken ct)
    {
        var res = await purchasingService.UpdateSupplierAsync(id, request, ct);
        return res.IsSuccess ? Ok(new ApiResponse<SupplierDto>(true, res.Value, "Supplier updated.")) : res.ToActionResult();
    }

    [HttpDelete("suppliers/{id:guid}")]
    [RequirePermission(Permissions.PurchasingManage)]
    public async Task<IActionResult> DeleteSupplier(Guid id, CancellationToken ct)
    {
        var res = await purchasingService.DeleteSupplierAsync(id, ct);
        return res.ToActionResult("Supplier archived.");
    }

    [HttpGet("orders")]
    [RequirePermission(Permissions.PurchasingRead)]
    public async Task<IActionResult> GetOrders(
        [FromQuery] string? status,
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 50,
        CancellationToken ct = default)
    {
        var res = await purchasingService.GetOrdersAsync(status, page, pageSize, ct);
        return res.IsSuccess ? Ok(new ApiResponse<PagedResponse<PurchaseOrderDto>>(true, res.Value)) : res.ToActionResult();
    }

    [HttpGet("orders/{id:guid}")]
    [RequirePermission(Permissions.PurchasingRead)]
    public async Task<IActionResult> GetOrderById(Guid id, CancellationToken ct)
    {
        var res = await purchasingService.GetOrderByIdAsync(id, ct);
        return res.IsSuccess ? Ok(new ApiResponse<PurchaseOrderDto>(true, res.Value)) : res.ToActionResult();
    }

    [HttpPost("orders")]
    [RequirePermission(Permissions.PurchasingManage)]
    public async Task<IActionResult> CreateOrder(
        [FromBody] CreatePurchaseOrderRequest request,
        [FromServices] IValidator<CreatePurchaseOrderRequest> validator,
        CancellationToken ct)
    {
        var validation = await validator.ValidateAsync(request, ct);
        if (!validation.IsValid)
            return ValidationProblem(new ValidationProblemDetails(validation.ToDictionary()));

        var res = await purchasingService.CreateOrderAsync(request, ct);
        return res.IsSuccess
            ? CreatedAtAction(nameof(GetOrderById), new { id = res.Value.Id }, new ApiResponse<PurchaseOrderDto>(true, res.Value, "Purchase order created."))
            : res.ToActionResult();
    }

    [HttpPost("orders/{id:guid}/receive")]
    [RequirePermission(Permissions.PurchasingManage)]
    public async Task<IActionResult> ReceiveOrder(Guid id, [FromBody] ReceiveGoodsRequest? request, CancellationToken ct)
    {
        var res = await purchasingService.ReceiveOrderAsync(id, request, ct);
        return res.IsSuccess ? Ok(new ApiResponse<PurchaseOrderDto>(true, res.Value, "Purchase order received and inventory updated.")) : res.ToActionResult();
    }
}
