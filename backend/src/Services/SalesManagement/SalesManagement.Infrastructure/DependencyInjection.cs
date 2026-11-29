using System.Net.Http.Json;
using System.Security.Cryptography;
using eClinic.SalesManagement.Application;
using eClinic.SalesManagement.Contracts;
using eClinic.SalesManagement.Domain.Entities;
using eClinic.SalesManagement.Infrastructure.Persistence;
using eClinic.ServiceDefaults;
using eClinic.SharedContracts.Events;
using eClinic.SharedContracts.Tenancy;
using eClinic.SharedKernel.Results;
using eClinic.SharedKernel.Tenancy;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;

namespace eClinic.SalesManagement.Infrastructure;

public sealed class HttpSalesInventoryClient(HttpClient httpClient) : ISalesInventoryClient
{
    private sealed record DeductItem(Guid ProductId, string ProductName, int Quantity);
    private sealed record DeductPayload(string ReferenceNumber, IReadOnlyList<DeductItem> Items);

    public async Task<Result> DeductFefoAsync(string referenceNumber, IReadOnlyList<SaleLineItemRequest> items, CancellationToken ct = default)
    {
        var payload = new DeductPayload(referenceNumber, items.Select(i => new DeductItem(i.ProductId, i.ProductName, i.Quantity)).ToList());
        using var resp = await httpClient.PostAsJsonAsync("/api/inventory/deduct", payload, ct);
        if (resp.IsSuccessStatusCode) return Result.Success();

        var errText = await resp.Content.ReadAsStringAsync(ct);
        return Result.Failure(Error.Validation("sales.stock_deduction_failed", $"Stock deduction rejected ({(int)resp.StatusCode}): {errText}"));
    }

    public async Task<Result> RestoreStockAsync(string referenceNumber, IReadOnlyList<SaleLineItemRequest> items, CancellationToken ct = default)
    {
        var payload = items.Select(i => new DeductItem(i.ProductId, i.ProductName, i.Quantity)).ToList();
        using var resp = await httpClient.PostAsJsonAsync($"/api/inventory/restore?referenceNumber={Uri.EscapeDataString(referenceNumber)}", payload, ct);
        return resp.IsSuccessStatusCode
            ? Result.Success()
            : Result.Failure(Error.Failure("sales.stock_restore_failed", $"Stock restore failed ({(int)resp.StatusCode})."));
    }
}

public sealed class HttpSalesFinanceClient(HttpClient httpClient) : ISalesFinanceClient
{
    private sealed record SalePayload(string InvoiceNumber, string CustomerName, decimal GrandTotal, decimal AmountPaid, string PaymentMethod);
    private sealed record PaymentPayload(string PaymentDirection, string Counterparty, decimal Amount, string PaymentMethod, string ReferenceNumber, string? Notes);

    public async Task<Result> RecordSaleAsync(string invoiceNumber, string customerName, decimal grandTotal, decimal amountPaid, string paymentMethod, CancellationToken ct = default)
    {
        try
        {
            using var resp = await httpClient.PostAsJsonAsync("/api/finance/internal/record-sale",
                new SalePayload(invoiceNumber, customerName, grandTotal, amountPaid, paymentMethod), ct);
            return resp.IsSuccessStatusCode ? Result.Success() : Result.Failure(Error.Failure("sales.finance_sync_failed", "Finance sync failed."));
        }
        catch
        {
            return Result.Success();
        }
    }

    public async Task<Result> RecordCustomerPaymentAsync(string customerName, decimal amount, string paymentMethod, string referenceNumber, CancellationToken ct = default)
    {
        try
        {
            using var resp = await httpClient.PostAsJsonAsync("/api/finance/internal/record-payment",
                new PaymentPayload("CustomerPayment", customerName, amount, paymentMethod, referenceNumber, $"Invoice payment {referenceNumber}"), ct);
            return resp.IsSuccessStatusCode ? Result.Success() : Result.Failure(Error.Failure("sales.finance_payment_sync_failed", "Finance payment sync failed."));
        }
        catch
        {
            return Result.Success();
        }
    }
}

public sealed class HttpSalesCustomerClient(HttpClient httpClient) : ISalesCustomerClient
{
    private sealed record SalePayload(Guid CustomerId, string InvoiceNumber, decimal GrandTotal, decimal AmountPaid);
    private sealed record PaymentPayload(decimal Amount, string ReferenceNumber, string? Notes);

    public async Task<Result> RecordCustomerSaleAsync(Guid customerId, string invoiceNumber, decimal grandTotal, decimal amountPaid, CancellationToken ct = default)
    {
        try
        {
            using var resp = await httpClient.PostAsJsonAsync("/api/customers/internal/record-sale",
                new SalePayload(customerId, invoiceNumber, grandTotal, amountPaid), ct);
            return resp.IsSuccessStatusCode ? Result.Success() : Result.Failure(Error.Failure("sales.customer_sync_failed", "Customer sync failed."));
        }
        catch
        {
            return Result.Success();
        }
    }

    public async Task<Result> RecordCustomerPaymentAsync(Guid customerId, decimal amount, string referenceNumber, string? notes, CancellationToken ct = default)
    {
        try
        {
            using var resp = await httpClient.PostAsJsonAsync($"/api/customers/{customerId}/internal-payment",
                new PaymentPayload(amount, referenceNumber, notes), ct);
            return resp.IsSuccessStatusCode ? Result.Success() : Result.Failure(Error.Failure("sales.customer_payment_sync_failed", "Customer payment sync failed."));
        }
        catch
        {
            return Result.Success();
        }
    }
}

public sealed class SalesService(
    SalesManagementDbContext db,
    ITenantContext tenantContext,
    ISalesInventoryClient inventoryClient,
    ISalesFinanceClient financeClient,
    ISalesCustomerClient customerClient,
    IAuditEventClient auditClient,
    ICurrentUser? currentUser = null) : ISalesService
{
    public async Task<Result<PagedResponse<SaleInvoiceDto>>> GetSalesAsync(
        string? paymentStatus,
        string? search,
        DateTime? fromUtc,
        DateTime? toUtc,
        int page,
        int pageSize,
        CancellationToken ct = default)
    {
        tenantContext.EnsureTenantId();
        page = Math.Max(1, page);
        pageSize = Math.Clamp(pageSize, 1, 200);

        var query = db.SaleInvoices.Include(i => i.Items).AsNoTracking();
        if (!string.IsNullOrWhiteSpace(paymentStatus) && Enum.TryParse<SalePaymentStatus>(paymentStatus, true, out var status))
            query = query.Where(s => s.PaymentStatus == status);
        if (fromUtc.HasValue)
            query = query.Where(s => s.SaleDateUtc >= fromUtc.Value);
        if (toUtc.HasValue)
            query = query.Where(s => s.SaleDateUtc <= toUtc.Value);
        if (!string.IsNullOrWhiteSpace(search))
        {
            var term = search.Trim().ToLowerInvariant();
            query = query.Where(s => s.InvoiceNumber.ToLower().Contains(term) || s.CustomerName.ToLower().Contains(term));
        }

        var total = await query.CountAsync(ct);
        var items = await query.OrderByDescending(s => s.SaleDateUtc).Skip((page - 1) * pageSize).Take(pageSize).ToListAsync(ct);
        return Result.Success(new PagedResponse<SaleInvoiceDto>(items.Select(Map).ToList(), total, page, pageSize));
    }

    public async Task<Result<SaleInvoiceDto>> GetByIdAsync(Guid id, CancellationToken ct = default)
    {
        tenantContext.EnsureTenantId();
        var inv = await db.SaleInvoices.Include(i => i.Items).AsNoTracking().FirstOrDefaultAsync(i => i.Id == id, ct);
        return inv is null
            ? Result.Failure<SaleInvoiceDto>(Error.NotFound("sales.not_found", "Sale invoice not found."))
            : Result.Success(Map(inv));
    }

    public async Task<Result<SaleReceiptDto>> GetReceiptAsync(Guid id, CancellationToken ct = default)
    {
        var invRes = await GetByIdAsync(id, ct);
        if (invRes.IsFailure) return Result.Failure<SaleReceiptDto>(invRes.Error);
        var i = invRes.Value;
        return Result.Success(new SaleReceiptDto(
            i.InvoiceNumber, i.ReceiptNumber, i.SaleDateUtc, i.CustomerName,
            i.PaymentMethod, i.PaymentStatus, i.Subtotal, i.DiscountTotal,
            i.GrandTotal, i.AmountPaid, i.BalanceDue, i.Items));
    }

    public async Task<Result<SaleInvoiceDto>> CreateSaleAsync(CreateSaleRequest request, CancellationToken ct = default)
    {
        var tenantId = tenantContext.EnsureTenantId();

        decimal subtotal = 0m;
        decimal lineDiscounts = 0m;
        var lineEntities = new List<SaleLineItem>(request.Items.Count);

        foreach (var item in request.Items)
        {
            var gross = Math.Round(item.Quantity * item.UnitPrice, 2);
            if (item.Discount > gross)
                return Result.Failure<SaleInvoiceDto>(Error.Validation("sales.invalid_discount", $"Discount for '{item.ProductName}' exceeds line amount."));

            subtotal += gross;
            lineDiscounts += item.Discount;
            lineEntities.Add(new SaleLineItem
            {
                ProductId = item.ProductId,
                ProductName = item.ProductName.Trim(),
                Quantity = item.Quantity,
                UnitPrice = item.UnitPrice,
                Discount = item.Discount,
                LineTotal = gross - item.Discount
            });
        }

        var totalDiscount = Math.Round(lineDiscounts + request.InvoiceDiscount, 2);
        if (totalDiscount > subtotal)
            return Result.Failure<SaleInvoiceDto>(Error.Validation("sales.invalid_discount", "Total discount cannot exceed subtotal."));

        var grandTotal = Math.Round(subtotal - totalDiscount, 2);
        var isCredit = string.Equals(request.PaymentMethod, "Credit", StringComparison.OrdinalIgnoreCase);
        var amountPaid = request.AmountPaid ?? (isCredit ? 0m : grandTotal);
        amountPaid = Math.Clamp(Math.Round(amountPaid, 2), 0m, grandTotal);

        var status = amountPaid >= grandTotal
            ? SalePaymentStatus.Paid
            : amountPaid > 0
                ? SalePaymentStatus.Partial
                : SalePaymentStatus.Pending;

        var suffix = $"{DateTime.UtcNow:yyyyMMdd}-{RandomNumberGenerator.GetInt32(1000, 9999)}";
        var invoiceNumber = $"INV-{suffix}";
        var receiptNumber = $"RCP-{suffix}";

        // Deduct FEFO stock first; fail cleanly if insufficient or expired-only stock
        var deductResult = await inventoryClient.DeductFefoAsync(invoiceNumber, request.Items, ct);
        if (deductResult.IsFailure)
            return Result.Failure<SaleInvoiceDto>(deductResult.Error);

        var invoice = new SaleInvoice
        {
            TenantId = tenantId,
            InvoiceNumber = invoiceNumber,
            ReceiptNumber = receiptNumber,
            CustomerId = request.CustomerId,
            CustomerName = request.CustomerName.Trim(),
            Subtotal = subtotal,
            DiscountTotal = totalDiscount,
            GrandTotal = grandTotal,
            AmountPaid = amountPaid,
            PaymentMethod = request.PaymentMethod.Trim(),
            PaymentStatus = status,
            CashierUserId = currentUser?.UserId,
            Notes = request.Notes?.Trim() ?? string.Empty,
            Items = lineEntities
        };

        db.SaleInvoices.Add(invoice);
        await db.SaveChangesAsync(ct);

        await financeClient.RecordSaleAsync(invoice.InvoiceNumber, invoice.CustomerName, invoice.GrandTotal, invoice.AmountPaid, invoice.PaymentMethod, ct);
        if (invoice.CustomerId.HasValue)
        {
            await customerClient.RecordCustomerSaleAsync(invoice.CustomerId.Value, invoice.InvoiceNumber, invoice.GrandTotal, invoice.AmountPaid, ct);
        }

        await auditClient.PublishAsync(new AuditEventMessage(
            tenantId,
            "tenant",
            currentUser?.UserId,
            currentUser?.Email ?? string.Empty,
            tenantContext.TenantType,
            "SalesManagement",
            "SaleCompleted",
            "SaleInvoice",
            invoice.Id.ToString(),
            $"Completed POS sale {invoice.InvoiceNumber} ({invoice.GrandTotal:C2}, {invoice.PaymentStatus}).",
            DateTime.UtcNow), ct);

        return Result.Success(Map(invoice));
    }

    public async Task<Result<SaleInvoiceDto>> RecordPaymentAsync(Guid id, RecordSalePaymentRequest request, CancellationToken ct = default)
    {
        var tenantId = tenantContext.EnsureTenantId();
        if (request.Amount <= 0)
            return Result.Failure<SaleInvoiceDto>(Error.Validation("sales.invalid_payment", "Payment amount must be positive."));

        var inv = await db.SaleInvoices.Include(i => i.Items).FirstOrDefaultAsync(i => i.Id == id, ct);
        if (inv is null)
            return Result.Failure<SaleInvoiceDto>(Error.NotFound("sales.not_found", "Sale invoice not found."));
        if (inv.PaymentStatus == SalePaymentStatus.Voided)
            return Result.Failure<SaleInvoiceDto>(Error.Conflict("sales.voided", "Cannot pay a voided invoice."));

        var appliedAmount = Math.Min(inv.BalanceDue, Math.Round(request.Amount, 2));
        inv.AmountPaid = Math.Min(inv.GrandTotal, inv.AmountPaid + appliedAmount);
        inv.PaymentStatus = inv.AmountPaid >= inv.GrandTotal ? SalePaymentStatus.Paid : SalePaymentStatus.Partial;
        inv.UpdatedAtUtc = DateTime.UtcNow;

        await db.SaveChangesAsync(ct);

        if (appliedAmount > 0)
        {
            await financeClient.RecordCustomerPaymentAsync(inv.CustomerName, appliedAmount, request.PaymentMethod, inv.InvoiceNumber, ct);
            if (inv.CustomerId.HasValue)
            {
                await customerClient.RecordCustomerPaymentAsync(inv.CustomerId.Value, appliedAmount, inv.InvoiceNumber, $"Invoice payment ({request.PaymentMethod})", ct);
            }

            await auditClient.PublishAsync(new AuditEventMessage(
                tenantId,
                "tenant",
                currentUser?.UserId,
                currentUser?.Email ?? string.Empty,
                tenantContext.TenantType,
                "SalesManagement",
                "SalePaymentRecorded",
                "SaleInvoice",
                inv.Id.ToString(),
                $"Recorded payment of {appliedAmount:C2} on invoice {inv.InvoiceNumber}.",
                DateTime.UtcNow), ct);
        }

        return Result.Success(Map(inv));
    }

    public async Task<Result<SaleInvoiceDto>> VoidSaleAsync(Guid id, CancellationToken ct = default)
    {
        var tenantId = tenantContext.EnsureTenantId();
        var inv = await db.SaleInvoices.Include(i => i.Items).FirstOrDefaultAsync(i => i.Id == id, ct);
        if (inv is null)
            return Result.Failure<SaleInvoiceDto>(Error.NotFound("sales.not_found", "Sale invoice not found."));
        if (inv.PaymentStatus == SalePaymentStatus.Voided)
            return Result.Failure<SaleInvoiceDto>(Error.Conflict("sales.already_voided", "Sale invoice is already voided."));

        var itemsToRestore = inv.Items.Select(i => new SaleLineItemRequest(i.ProductId, i.ProductName, i.Quantity, i.UnitPrice, i.Discount)).ToList();
        await inventoryClient.RestoreStockAsync(inv.InvoiceNumber, itemsToRestore, ct);

        inv.PaymentStatus = SalePaymentStatus.Voided;
        inv.UpdatedAtUtc = DateTime.UtcNow;
        await db.SaveChangesAsync(ct);

        await auditClient.PublishAsync(new AuditEventMessage(
            tenantId,
            "tenant",
            currentUser?.UserId,
            currentUser?.Email ?? string.Empty,
            tenantContext.TenantType,
            "SalesManagement",
            "SaleVoided",
            "SaleInvoice",
            inv.Id.ToString(),
            $"Voided invoice {inv.InvoiceNumber} and restored stock.",
            DateTime.UtcNow), ct);

        return Result.Success(Map(inv));
    }

    private static SaleInvoiceDto Map(SaleInvoice s) => new(
        s.Id, s.TenantId, s.InvoiceNumber, s.ReceiptNumber, s.CustomerId, s.CustomerName,
        s.Subtotal, s.DiscountTotal, s.GrandTotal, s.AmountPaid, s.BalanceDue,
        s.PaymentMethod, s.PaymentStatus.ToString(), s.SaleDateUtc, s.Notes,
        s.Items.Select(i => new SaleLineItemDto(i.Id, i.ProductId, i.ProductName, i.Quantity, i.UnitPrice, i.Discount, i.LineTotal)).ToList());
}

public static class DependencyInjection
{
    public static IServiceCollection AddSalesManagementInfrastructure(
        this IServiceCollection services,
        IConfiguration configuration)
    {
        var connectionString = configuration.GetConnectionString("SalesManagementDb")
            ?? configuration.GetConnectionString("DefaultConnection")
            ?? "Host=localhost;Port=5432;Database=eclinic_erp;Username=postgres;Password=postgres";

        services.AddDbContext<SalesManagementDbContext>(options =>
            options.UseNpgsql(connectionString, npgsql =>
                npgsql.MigrationsHistoryTable("__EFMigrationsHistory", SalesManagementDbContext.SchemaName)));

        services.AddEClinicInternalClients(configuration);
        var urls = configuration.GetSection("Services").Get<InternalServiceUrls>() ?? new InternalServiceUrls();

        services.AddHttpClient<ISalesInventoryClient, HttpSalesInventoryClient>(c =>
        {
            c.BaseAddress = new Uri(urls.InventoryManagement);
            c.Timeout = TimeSpan.FromSeconds(15);
        }).AddHttpMessageHandler<ServiceForwardingHandler>();

        services.AddHttpClient<ISalesFinanceClient, HttpSalesFinanceClient>(c =>
        {
            c.BaseAddress = new Uri(urls.FinanceManagement);
            c.Timeout = TimeSpan.FromSeconds(15);
        }).AddHttpMessageHandler<ServiceForwardingHandler>();

        services.AddHttpClient<ISalesCustomerClient, HttpSalesCustomerClient>(c =>
        {
            c.BaseAddress = new Uri(urls.CustomerManagement);
            c.Timeout = TimeSpan.FromSeconds(15);
        }).AddHttpMessageHandler<ServiceForwardingHandler>();

        services.AddScoped<ISalesService, SalesService>();
        services.AddSalesManagementApplication();
        return services;
    }
}
