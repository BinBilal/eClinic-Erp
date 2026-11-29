using eClinic.CustomerManagement.Application;
using eClinic.CustomerManagement.Contracts;
using eClinic.ServiceDefaults;
using eClinic.SharedContracts.Authorization;
using eClinic.SharedContracts.Tenancy;
using FluentValidation;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace eClinic.CustomerManagement.Api.Controllers;

[ApiController]
[Route("api/customers")]
[Authorize]
[RequireTenantScope]
public sealed class CustomersController(ICustomerService customerService) : ControllerBase
{
    [HttpGet]
    [RequirePermission(Permissions.CustomersRead)]
    public async Task<IActionResult> GetAll(
        [FromQuery] string? search,
        [FromQuery] string? customerType,
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 50,
        CancellationToken ct = default)
    {
        var res = await customerService.GetCustomersAsync(search, customerType, page, pageSize, ct);
        return res.IsSuccess ? Ok(new ApiResponse<PagedResponse<CustomerDto>>(true, res.Value)) : res.ToActionResult();
    }

    [HttpGet("{id:guid}")]
    [RequirePermission(Permissions.CustomersRead)]
    public async Task<IActionResult> GetById(Guid id, CancellationToken ct)
    {
        var res = await customerService.GetByIdAsync(id, ct);
        return res.IsSuccess ? Ok(new ApiResponse<CustomerDto>(true, res.Value)) : res.ToActionResult();
    }

    [HttpPost]
    [RequirePermission(Permissions.CustomersManage)]
    public async Task<IActionResult> Create(
        [FromBody] CreateCustomerRequest request,
        [FromServices] IValidator<CreateCustomerRequest> validator,
        CancellationToken ct)
    {
        var validation = await validator.ValidateAsync(request, ct);
        if (!validation.IsValid)
            return ValidationProblem(new ValidationProblemDetails(validation.ToDictionary()));

        var res = await customerService.CreateAsync(request, ct);
        return res.IsSuccess
            ? CreatedAtAction(nameof(GetById), new { id = res.Value.Id }, new ApiResponse<CustomerDto>(true, res.Value, "Customer registered."))
            : res.ToActionResult();
    }

    [HttpPut("{id:guid}")]
    [RequirePermission(Permissions.CustomersManage)]
    public async Task<IActionResult> Update(Guid id, [FromBody] UpdateCustomerRequest request, CancellationToken ct)
    {
        var res = await customerService.UpdateAsync(id, request, ct);
        return res.IsSuccess ? Ok(new ApiResponse<CustomerDto>(true, res.Value, "Customer updated.")) : res.ToActionResult();
    }

    [HttpDelete("{id:guid}")]
    [RequirePermission(Permissions.CustomersManage)]
    public async Task<IActionResult> Delete(Guid id, CancellationToken ct)
    {
        var res = await customerService.DeleteAsync(id, ct);
        return res.ToActionResult("Customer archived.");
    }

    [HttpGet("{id:guid}/transactions")]
    [RequirePermission(Permissions.CustomersRead)]
    public async Task<IActionResult> GetTransactions(Guid id, CancellationToken ct)
    {
        var res = await customerService.GetTransactionsAsync(id, ct);
        return res.IsSuccess ? Ok(new ApiResponse<IReadOnlyList<CustomerTransactionDto>>(true, res.Value)) : res.ToActionResult();
    }

    [HttpPost("{id:guid}/payments")]
    [RequirePermission(Permissions.CustomersManage)]
    public async Task<IActionResult> RecordPayment(Guid id, [FromBody] RecordCustomerPaymentRequest request, CancellationToken ct)
    {
        var res = await customerService.RecordPaymentAsync(id, request, ct);
        return res.IsSuccess ? Ok(new ApiResponse<CustomerDto>(true, res.Value, "Customer payment recorded.")) : res.ToActionResult();
    }

    [HttpPost("internal/record-sale")]
    [RequirePermission(Permissions.SalesCreate)]
    public async Task<IActionResult> RecordSaleInternal([FromBody] RecordCustomerSaleRequest request, CancellationToken ct)
    {
        var res = await customerService.RecordSaleImpactAsync(request, ct);
        return res.ToActionResult("Customer sale recorded.");
    }

    [HttpPost("{id:guid}/internal-payment")]
    [RequirePermission(Permissions.SalesManage)]
    public async Task<IActionResult> RecordPaymentInternal(Guid id, [FromBody] RecordCustomerPaymentRequest request, CancellationToken ct)
    {
        var res = await customerService.RecordPaymentAsync(id, request, ct);
        return res.IsSuccess ? Ok(new ApiResponse<CustomerDto>(true, res.Value, "Customer payment synced.")) : res.ToActionResult();
    }
}
