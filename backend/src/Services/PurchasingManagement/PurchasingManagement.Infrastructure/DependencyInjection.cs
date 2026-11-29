using System.Net.Http.Json;
using System.Security.Cryptography;
using eClinic.PurchasingManagement.Application;
using eClinic.PurchasingManagement.Contracts;
using eClinic.PurchasingManagement.Domain.Entities;
using eClinic.PurchasingManagement.Infrastructure.Persistence;
using eClinic.ServiceDefaults;
using eClinic.SharedContracts.Events;
using eClinic.SharedContracts.Tenancy;
using eClinic.SharedKernel.Results;
using eClinic.SharedKernel.Tenancy;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;

namespace eClinic.PurchasingManagement.Infrastructure;

public sealed class HttpPurchasingInventoryClient(HttpClient httpClient) : IPurchasingInventoryClient
{
    private sealed record BatchItem(Guid ProductId, string ProductName, string BatchNumber, DateOnly ExpiryDate, int Quantity, decimal UnitCost);
    private sealed record Payload(string ReferenceNumber, IReadOnlyList<BatchItem> Items);

    public async Task<Result> ReceivePurchasedStockAsync(string poNumber, IReadOnlyList<PurchaseOrderItemDto> items, CancellationToken ct = default)
    {
        var payload = new Payload(poNumber, items.Select(i => new BatchItem(i.ProductId, i.ProductName, i.BatchNumber, i.ExpiryDate, i.Quantity, i.UnitCost)).ToList());
        using var resp = await httpClient.PostAsJsonAsync("/api/inventory/receive", payload, ct);
        return resp.IsSuccessStatusCode
            ? Result.Success()
            : Result.Failure(Error.Failure("purchasing.inventory_receive_failed", $"InventoryManagement returned {(int)resp.StatusCode}."));
    }
}

public sealed class HttpPurchasingFinanceClient(HttpClient httpClient) : IPurchasingFinanceClient
{
    private sealed record Payload(string PoNumber, string SupplierName, decimal TotalAmount);

    public async Task<Result> RecordPurchaseAsync(string poNumber, string supplierName, decimal totalAmount, CancellationToken ct = default)
    {
        try
        {
            using var resp = await httpClient.PostAsJsonAsync("/api/finance/internal/record-purchase", new Payload(poNumber, supplierName, totalAmount), ct);
            return resp.IsSuccessStatusCode
                ? Result.Success()
                : Result.Failure(Error.Failure("purchasing.finance_record_failed", $"FinanceManagement returned {(int)resp.StatusCode}."));
        }
        catch
        {
            return Result.Success();
        }
    }
}

public sealed class PurchasingService(
    PurchasingManagementDbContext db,
    ITenantContext tenantContext,
    IPurchasingInventoryClient inventoryClient,
    IPurchasingFinanceClient financeClient,
    IAuditEventClient auditClient,
    ICurrentUser? currentUser = null) : IPurchasingService
{
    public async Task<Result<PagedResponse<SupplierDto>>> GetSuppliersAsync(
        string? search,
        int page,
        int pageSize,
        CancellationToken ct = default)
    {
        tenantContext.EnsureTenantId();
        page = Math.Max(1, page);
        pageSize = Math.Clamp(pageSize, 1, 200);

        var query = db.Suppliers.AsNoTracking();
        if (!string.IsNullOrWhiteSpace(search))
        {
            var term = search.Trim().ToLowerInvariant();
            query = query.Where(s => s.Name.ToLower().Contains(term) || s.ContactPerson.ToLower().Contains(term) || s.Phone.ToLower().Contains(term));
        }

        var total = await query.CountAsync(ct);
        var items = await query.OrderBy(s => s.Name).Skip((page - 1) * pageSize).Take(pageSize).ToListAsync(ct);
        return Result.Success(new PagedResponse<SupplierDto>(items.Select(MapSupplier).ToList(), total, page, pageSize));
    }

    public async Task<Result<SupplierDto>> CreateSupplierAsync(CreateSupplierRequest request, CancellationToken ct = default)
    {
        var tenantId = tenantContext.EnsureTenantId();
        var supplier = new Supplier
        {
            TenantId = tenantId,
            Name = request.Name.Trim(),
            ContactPerson = request.ContactPerson.Trim(),
            Phone = request.Phone.Trim(),
            Email = request.Email?.Trim().ToLowerInvariant() ?? string.Empty,
            Address = request.Address?.Trim() ?? string.Empty,
            IsActive = true
        };

        db.Suppliers.Add(supplier);
        await db.SaveChangesAsync(ct);
        return Result.Success(MapSupplier(supplier));
    }

    public async Task<Result<SupplierDto>> UpdateSupplierAsync(Guid id, UpdateSupplierRequest request, CancellationToken ct = default)
    {
        tenantContext.EnsureTenantId();
        var supplier = await db.Suppliers.FirstOrDefaultAsync(s => s.Id == id, ct);
        if (supplier is null)
            return Result.Failure<SupplierDto>(Error.NotFound("purchasing.supplier_not_found", "Supplier not found."));

        supplier.Name = request.Name.Trim();
        supplier.ContactPerson = request.ContactPerson.Trim();
        supplier.Phone = request.Phone.Trim();
        supplier.Email = request.Email?.Trim().ToLowerInvariant() ?? string.Empty;
        supplier.Address = request.Address?.Trim() ?? string.Empty;
        supplier.IsActive = request.IsActive;
        supplier.UpdatedAtUtc = DateTime.UtcNow;

        await db.SaveChangesAsync(ct);
        return Result.Success(MapSupplier(supplier));
    }

    public async Task<Result> DeleteSupplierAsync(Guid id, CancellationToken ct = default)
    {
        tenantContext.EnsureTenantId();
        var supplier = await db.Suppliers.FirstOrDefaultAsync(s => s.Id == id, ct);
        if (supplier is null)
            return Result.Failure(Error.NotFound("purchasing.supplier_not_found", "Supplier not found."));

        supplier.IsDeleted = true;
        supplier.DeletedAtUtc = DateTime.UtcNow;
        await db.SaveChangesAsync(ct);
        return Result.Success();
    }

    public async Task<Result<PagedResponse<PurchaseOrderDto>>> GetOrdersAsync(string? status, int page, int pageSize, CancellationToken ct = default)
    {
        tenantContext.EnsureTenantId();
        page = Math.Max(1, page);
        pageSize = Math.Clamp(pageSize, 1, 200);

        var query = db.PurchaseOrders.Include(o => o.Items).AsNoTracking();
        if (!string.IsNullOrWhiteSpace(status) && Enum.TryParse<PurchaseOrderStatus>(status, true, out var parsed))
            query = query.Where(o => o.Status == parsed);

        var total = await query.CountAsync(ct);
        var items = await query.OrderByDescending(o => o.CreatedAtUtc).Skip((page - 1) * pageSize).Take(pageSize).ToListAsync(ct);
        return Result.Success(new PagedResponse<PurchaseOrderDto>(items.Select(MapOrder).ToList(), total, page, pageSize));
    }

    public async Task<Result<PurchaseOrderDto>> GetOrderByIdAsync(Guid id, CancellationToken ct = default)
    {
        tenantContext.EnsureTenantId();
        var order = await db.PurchaseOrders.Include(o => o.Items).AsNoTracking().FirstOrDefaultAsync(o => o.Id == id, ct);
        return order is null
            ? Result.Failure<PurchaseOrderDto>(Error.NotFound("purchasing.order_not_found", "Purchase order not found."))
            : Result.Success(MapOrder(order));
    }

    public async Task<Result<PurchaseOrderDto>> CreateOrderAsync(CreatePurchaseOrderRequest request, CancellationToken ct = default)
    {
        var tenantId = tenantContext.EnsureTenantId();
        var supplier = await db.Suppliers.FirstOrDefaultAsync(s => s.Id == request.SupplierId, ct);
        if (supplier is null)
            return Result.Failure<PurchaseOrderDto>(Error.NotFound("purchasing.supplier_not_found", "Supplier not found."));

        var poNumber = $"PO-{DateTime.UtcNow:yyyyMMdd}-{RandomNumberGenerator.GetInt32(1000, 9999)}";
        var order = new PurchaseOrder
        {
            TenantId = tenantId,
            PoNumber = poNumber,
            SupplierId = supplier.Id,
            SupplierName = supplier.Name,
            Status = PurchaseOrderStatus.Ordered,
            Notes = request.Notes?.Trim() ?? string.Empty
        };

        decimal total = 0m;
        foreach (var item in request.Items)
        {
            var lineTotal = Math.Round(item.Quantity * item.UnitCost, 2);
            total += lineTotal;
            order.Items.Add(new PurchaseOrderItem
            {
                ProductId = item.ProductId,
                ProductName = item.ProductName.Trim(),
                BatchNumber = item.BatchNumber.Trim().ToUpperInvariant(),
                ExpiryDate = item.ExpiryDate,
                Quantity = item.Quantity,
                ReceivedQuantity = 0,
                UnitCost = item.UnitCost,
                LineTotal = lineTotal
            });
        }
        order.TotalAmount = total;

        db.PurchaseOrders.Add(order);
        await db.SaveChangesAsync(ct);
        return Result.Success(MapOrder(order));
    }

    public async Task<Result<PurchaseOrderDto>> ReceiveOrderAsync(Guid orderId, ReceiveGoodsRequest? request, CancellationToken ct = default)
    {
        var tenantId = tenantContext.EnsureTenantId();
        var order = await db.PurchaseOrders
            .Include(o => o.Items)
            .Include(o => o.Supplier)
            .FirstOrDefaultAsync(o => o.Id == orderId, ct);

        if (order is null)
            return Result.Failure<PurchaseOrderDto>(Error.NotFound("purchasing.order_not_found", "Purchase order not found."));

        if (order.GoodsReceived)
            return Result.Failure<PurchaseOrderDto>(Error.Conflict("purchasing.already_received", "Purchase order has already been received."));

        var itemDtos = order.Items.Select(i => new PurchaseOrderItemDto(
            i.Id, i.ProductId, i.ProductName, i.BatchNumber, i.ExpiryDate,
            i.Quantity, i.Quantity, i.UnitCost, i.LineTotal)).ToList();

        var invResult = await inventoryClient.ReceivePurchasedStockAsync(order.PoNumber, itemDtos, ct);
        if (invResult.IsFailure)
            return Result.Failure<PurchaseOrderDto>(invResult.Error);

        foreach (var item in order.Items)
        {
            item.ReceivedQuantity = item.Quantity;
        }

        order.GoodsReceived = true;
        order.Status = PurchaseOrderStatus.Received;
        order.ReceivedAtUtc = DateTime.UtcNow;
        order.UpdatedAtUtc = DateTime.UtcNow;
        if (!string.IsNullOrWhiteSpace(request?.Notes))
            order.Notes = $"{order.Notes} | Received: {request.Notes.Trim()}".Trim(' ', '|');

        order.Supplier.BalancePayable += order.TotalAmount;
        order.Supplier.UpdatedAtUtc = DateTime.UtcNow;

        await db.SaveChangesAsync(ct);

        await financeClient.RecordPurchaseAsync(order.PoNumber, order.SupplierName, order.TotalAmount, ct);

        await auditClient.PublishAsync(new AuditEventMessage(
            tenantId,
            "tenant",
            currentUser?.UserId,
            currentUser?.Email ?? string.Empty,
            tenantContext.TenantType,
            "PurchasingManagement",
            "PurchaseOrderReceived",
            "PurchaseOrder",
            order.Id.ToString(),
            $"Received purchase order {order.PoNumber} ({order.TotalAmount:C2}) from {order.SupplierName}.",
            DateTime.UtcNow), ct);

        return Result.Success(MapOrder(order));
    }

    private static SupplierDto MapSupplier(Supplier s) => new(
        s.Id, s.TenantId, s.Name, s.ContactPerson, s.Phone, s.Email, s.Address, s.BalancePayable, s.IsActive, s.CreatedAtUtc);

    private static PurchaseOrderDto MapOrder(PurchaseOrder o) => new(
        o.Id, o.TenantId, o.PoNumber, o.SupplierId, o.SupplierName, o.Status.ToString(),
        o.TotalAmount, o.GoodsReceived, o.ReceivedAtUtc, o.Notes, o.CreatedAtUtc,
        o.Items.Select(i => new PurchaseOrderItemDto(
            i.Id, i.ProductId, i.ProductName, i.BatchNumber, i.ExpiryDate,
            i.Quantity, i.ReceivedQuantity, i.UnitCost, i.LineTotal)).ToList());
}

public static class DependencyInjection
{
    public static IServiceCollection AddPurchasingManagementInfrastructure(
        this IServiceCollection services,
        IConfiguration configuration)
    {
        var connectionString = configuration.GetConnectionString("PurchasingManagementDb")
            ?? configuration.GetConnectionString("DefaultConnection")
            ?? "Host=localhost;Port=5432;Database=eclinic_erp;Username=postgres;Password=postgres";

        services.AddDbContext<PurchasingManagementDbContext>(options =>
            options.UseNpgsql(connectionString, npgsql =>
                npgsql.MigrationsHistoryTable("__EFMigrationsHistory", PurchasingManagementDbContext.SchemaName)));

        services.AddEClinicInternalClients(configuration);
        var urls = configuration.GetSection("Services").Get<InternalServiceUrls>() ?? new InternalServiceUrls();
        services.AddHttpClient<IPurchasingInventoryClient, HttpPurchasingInventoryClient>(c =>
        {
            c.BaseAddress = new Uri(urls.InventoryManagement);
            c.Timeout = TimeSpan.FromSeconds(15);
        }).AddHttpMessageHandler<ServiceForwardingHandler>();

        services.AddHttpClient<IPurchasingFinanceClient, HttpPurchasingFinanceClient>(c =>
        {
            c.BaseAddress = new Uri(urls.FinanceManagement);
            c.Timeout = TimeSpan.FromSeconds(15);
        }).AddHttpMessageHandler<ServiceForwardingHandler>();

        services.AddScoped<IPurchasingService, PurchasingService>();
        services.AddPurchasingManagementApplication();
        return services;
    }
}
