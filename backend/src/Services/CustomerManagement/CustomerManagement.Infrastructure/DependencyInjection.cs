using eClinic.CustomerManagement.Application;
using eClinic.CustomerManagement.Contracts;
using eClinic.CustomerManagement.Domain.Entities;
using eClinic.CustomerManagement.Infrastructure.Persistence;
using eClinic.ServiceDefaults;
using eClinic.SharedContracts.Tenancy;
using eClinic.SharedKernel.Results;
using eClinic.SharedKernel.Tenancy;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;

namespace eClinic.CustomerManagement.Infrastructure;

public sealed class CustomerService(
    CustomerManagementDbContext db,
    ITenantContext tenantContext) : ICustomerService
{
    public async Task<Result<PagedResponse<CustomerDto>>> GetCustomersAsync(
        string? search,
        string? customerType,
        int page,
        int pageSize,
        CancellationToken ct = default)
    {
        tenantContext.EnsureTenantId();
        page = Math.Max(1, page);
        pageSize = Math.Clamp(pageSize, 1, 200);

        var query = db.Customers.AsNoTracking();
        if (!string.IsNullOrWhiteSpace(customerType))
            query = query.Where(c => c.CustomerType.ToLower() == customerType.Trim().ToLower());
        if (!string.IsNullOrWhiteSpace(search))
        {
            var term = search.Trim().ToLowerInvariant();
            query = query.Where(c => c.FullName.ToLower().Contains(term) || c.Phone.ToLower().Contains(term));
        }

        var total = await query.CountAsync(ct);
        var items = await query.OrderBy(c => c.FullName).Skip((page - 1) * pageSize).Take(pageSize).ToListAsync(ct);
        return Result.Success(new PagedResponse<CustomerDto>(items.Select(Map).ToList(), total, page, pageSize));
    }

    public async Task<Result<CustomerDto>> GetByIdAsync(Guid id, CancellationToken ct = default)
    {
        tenantContext.EnsureTenantId();
        var item = await db.Customers.AsNoTracking().FirstOrDefaultAsync(c => c.Id == id, ct);
        return item is null
            ? Result.Failure<CustomerDto>(Error.NotFound("customer.not_found", "Customer not found."))
            : Result.Success(Map(item));
    }

    public async Task<Result<CustomerDto>> CreateAsync(CreateCustomerRequest request, CancellationToken ct = default)
    {
        var tenantId = tenantContext.EnsureTenantId();
        var customer = new Customer
        {
            TenantId = tenantId,
            FullName = request.FullName.Trim(),
            CustomerType = request.CustomerType.Trim(),
            Phone = request.Phone.Trim(),
            Email = request.Email?.Trim().ToLowerInvariant() ?? string.Empty,
            Address = request.Address?.Trim() ?? string.Empty,
            IsActive = true
        };

        db.Customers.Add(customer);
        await db.SaveChangesAsync(ct);
        return Result.Success(Map(customer));
    }

    public async Task<Result<CustomerDto>> UpdateAsync(Guid id, UpdateCustomerRequest request, CancellationToken ct = default)
    {
        tenantContext.EnsureTenantId();
        var customer = await db.Customers.FirstOrDefaultAsync(c => c.Id == id, ct);
        if (customer is null)
            return Result.Failure<CustomerDto>(Error.NotFound("customer.not_found", "Customer not found."));

        customer.FullName = request.FullName.Trim();
        customer.CustomerType = request.CustomerType.Trim();
        customer.Phone = request.Phone.Trim();
        customer.Email = request.Email?.Trim().ToLowerInvariant() ?? string.Empty;
        customer.Address = request.Address?.Trim() ?? string.Empty;
        customer.IsActive = request.IsActive;
        customer.UpdatedAtUtc = DateTime.UtcNow;

        await db.SaveChangesAsync(ct);
        return Result.Success(Map(customer));
    }

    public async Task<Result> DeleteAsync(Guid id, CancellationToken ct = default)
    {
        tenantContext.EnsureTenantId();
        var customer = await db.Customers.FirstOrDefaultAsync(c => c.Id == id, ct);
        if (customer is null)
            return Result.Failure(Error.NotFound("customer.not_found", "Customer not found."));

        customer.IsDeleted = true;
        customer.DeletedAtUtc = DateTime.UtcNow;
        await db.SaveChangesAsync(ct);
        return Result.Success();
    }

    public async Task<Result<IReadOnlyList<CustomerTransactionDto>>> GetTransactionsAsync(Guid customerId, CancellationToken ct = default)
    {
        tenantContext.EnsureTenantId();
        var items = await db.CustomerBalanceTransactions.AsNoTracking()
            .Where(t => t.CustomerId == customerId)
            .OrderByDescending(t => t.OccurredAtUtc)
            .Select(t => new CustomerTransactionDto(t.Id, t.CustomerId, t.TransactionType, t.Amount, t.BalanceAfter, t.ReferenceNumber, t.Notes, t.OccurredAtUtc))
            .ToListAsync(ct);

        return Result.Success<IReadOnlyList<CustomerTransactionDto>>(items);
    }

    public async Task<Result> RecordSaleImpactAsync(RecordCustomerSaleRequest request, CancellationToken ct = default)
    {
        var tenantId = tenantContext.EnsureTenantId();
        var customer = await db.Customers.FirstOrDefaultAsync(c => c.Id == request.CustomerId, ct);
        if (customer is null)
            return Result.Success(); // Walk-in / unregistered customer ID

        customer.TotalPurchases += request.GrandTotal;
        var unpaid = Math.Max(0m, request.GrandTotal - request.AmountPaid);
        customer.BalanceReceivable += unpaid;
        customer.UpdatedAtUtc = DateTime.UtcNow;

        db.CustomerBalanceTransactions.Add(new CustomerBalanceTransaction
        {
            TenantId = tenantId,
            CustomerId = customer.Id,
            TransactionType = "Sale",
            Amount = request.GrandTotal,
            BalanceAfter = customer.BalanceReceivable,
            ReferenceNumber = request.InvoiceNumber,
            Notes = unpaid > 0 ? $"Credit/partial sale ({unpaid:C2} receivable)" : "Paid in full"
        });

        await db.SaveChangesAsync(ct);
        return Result.Success();
    }

    public async Task<Result<CustomerDto>> RecordPaymentAsync(
        Guid customerId,
        RecordCustomerPaymentRequest request,
        CancellationToken ct = default)
    {
        var tenantId = tenantContext.EnsureTenantId();
        if (request.Amount <= 0)
            return Result.Failure<CustomerDto>(Error.Validation("customer.invalid_payment", "Payment amount must be positive."));

        var customer = await db.Customers.FirstOrDefaultAsync(c => c.Id == customerId, ct);
        if (customer is null)
            return Result.Failure<CustomerDto>(Error.NotFound("customer.not_found", "Customer not found."));

        customer.BalanceReceivable = Math.Max(0m, customer.BalanceReceivable - request.Amount);
        customer.UpdatedAtUtc = DateTime.UtcNow;

        db.CustomerBalanceTransactions.Add(new CustomerBalanceTransaction
        {
            TenantId = tenantId,
            CustomerId = customer.Id,
            TransactionType = "Payment",
            Amount = request.Amount,
            BalanceAfter = customer.BalanceReceivable,
            ReferenceNumber = request.ReferenceNumber,
            Notes = request.Notes?.Trim() ?? "Customer payment"
        });

        await db.SaveChangesAsync(ct);
        return Result.Success(Map(customer));
    }

    private static CustomerDto Map(Customer c) => new(
        c.Id, c.TenantId, c.FullName, c.CustomerType, c.Phone, c.Email,
        c.Address, c.BalanceReceivable, c.TotalPurchases, c.IsActive, c.CreatedAtUtc);
}

public static class DependencyInjection
{
    public static IServiceCollection AddCustomerManagementInfrastructure(
        this IServiceCollection services,
        IConfiguration configuration)
    {
        var connectionString = configuration.GetConnectionString("CustomerManagementDb")
            ?? configuration.GetConnectionString("DefaultConnection")
            ?? "Host=localhost;Port=5432;Database=eclinic_erp;Username=postgres;Password=postgres";

        services.AddDbContext<CustomerManagementDbContext>(options =>
            options.UseNpgsql(connectionString, npgsql =>
                npgsql.MigrationsHistoryTable("__EFMigrationsHistory", CustomerManagementDbContext.SchemaName)));

        services.AddEClinicInternalClients(configuration);
        services.AddScoped<ICustomerService, CustomerService>();
        services.AddCustomerManagementApplication();
        return services;
    }
}
