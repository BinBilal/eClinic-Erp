using eClinic.ProductManagement.Application;
using eClinic.ProductManagement.Contracts;
using eClinic.ServiceDefaults;
using eClinic.SharedContracts.Authorization;
using eClinic.SharedContracts.Tenancy;
using FluentValidation;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace eClinic.ProductManagement.Api.Controllers;

[ApiController]
[Route("api/products")]
[Authorize]
[RequireTenantScope]
public sealed class ProductsController(IProductService productService) : ControllerBase
{
    [HttpGet]
    [RequirePermission(Permissions.ProductsRead)]
    public async Task<IActionResult> GetAll(
        [FromQuery] string? category,
        [FromQuery] string? search,
        [FromQuery] bool? activeOnly,
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 50,
        CancellationToken ct = default)
    {
        var res = await productService.GetProductsAsync(category, search, activeOnly, page, pageSize, ct);
        return res.IsSuccess ? Ok(new ApiResponse<PagedResponse<ProductDto>>(true, res.Value)) : res.ToActionResult();
    }

    [HttpGet("{id:guid}")]
    [RequirePermission(Permissions.ProductsRead)]
    public async Task<IActionResult> GetById(Guid id, CancellationToken ct)
    {
        var res = await productService.GetByIdAsync(id, ct);
        return res.IsSuccess ? Ok(new ApiResponse<ProductDto>(true, res.Value)) : res.ToActionResult();
    }

    [HttpPost]
    [RequirePermission(Permissions.ProductsManage)]
    public async Task<IActionResult> Create(
        [FromBody] CreateProductRequest request,
        [FromServices] IValidator<CreateProductRequest> validator,
        CancellationToken ct)
    {
        var validation = await validator.ValidateAsync(request, ct);
        if (!validation.IsValid)
            return ValidationProblem(new ValidationProblemDetails(validation.ToDictionary()));

        var res = await productService.CreateAsync(request, ct);
        return res.IsSuccess
            ? CreatedAtAction(nameof(GetById), new { id = res.Value.Id }, new ApiResponse<ProductDto>(true, res.Value, "Product created."))
            : res.ToActionResult();
    }

    [HttpPut("{id:guid}")]
    [RequirePermission(Permissions.ProductsManage)]
    public async Task<IActionResult> Update(Guid id, [FromBody] UpdateProductRequest request, CancellationToken ct)
    {
        var res = await productService.UpdateAsync(id, request, ct);
        return res.IsSuccess ? Ok(new ApiResponse<ProductDto>(true, res.Value, "Product updated.")) : res.ToActionResult();
    }

    [HttpDelete("{id:guid}")]
    [RequirePermission(Permissions.ProductsManage)]
    public async Task<IActionResult> Delete(Guid id, CancellationToken ct)
    {
        var res = await productService.DeleteAsync(id, ct);
        return res.ToActionResult("Product archived.");
    }

    [HttpGet("categories")]
    [RequirePermission(Permissions.ProductsRead)]
    public async Task<IActionResult> GetCategories(CancellationToken ct)
    {
        var res = await productService.GetCategoriesAsync(ct);
        return res.IsSuccess ? Ok(new ApiResponse<IReadOnlyList<ProductCategoryDto>>(true, res.Value)) : res.ToActionResult();
    }

    [HttpPost("categories")]
    [RequirePermission(Permissions.ProductsManage)]
    public async Task<IActionResult> CreateCategory(
        [FromBody] CreateCategoryRequest request,
        [FromServices] IValidator<CreateCategoryRequest> validator,
        CancellationToken ct)
    {
        var validation = await validator.ValidateAsync(request, ct);
        if (!validation.IsValid)
            return ValidationProblem(new ValidationProblemDetails(validation.ToDictionary()));

        var res = await productService.CreateCategoryAsync(request, ct);
        return res.IsSuccess ? Ok(new ApiResponse<ProductCategoryDto>(true, res.Value, "Category created.")) : res.ToActionResult();
    }
}
