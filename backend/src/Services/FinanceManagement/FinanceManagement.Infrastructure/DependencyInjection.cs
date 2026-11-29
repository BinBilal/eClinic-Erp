using System.Globalization;
using System.Security.Cryptography;
using eClinic.FinanceManagement.Application;
using eClinic.FinanceManagement.Contracts;
using eClinic.FinanceManagement.Domain.Entities;
using eClinic.FinanceManagement.Infrastructure.Persistence;
using eClinic.ServiceDefaults;
using eClinic.SharedContracts.Tenancy;
using eClinic.SharedKernel.Results;
using eClinic.SharedKernel.Tenancy;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;

namespace eClinic.FinanceManagement.Infrastructure;

public sealed class FinanceService(
    FinanceManagementDbContext db,
    ITenantContext tenantContext) : IFinanceService
{
    public async Task<Result<FinanceOverviewDto>> GetOverviewAsync(string period, CancellationToken ct = default)
    {
        tenantContext.EnsureTenantId();
        var normalizedPeriod = period?.Trim().ToLowerInvariant() switch
        {
            "weekly" => "weekly",
            "yearly" => "yearly",
            _ => "monthly"
        };

        var now = DateTime.UtcNow;
        var (currentStart, prevStart, bucketCount) = normalizedPeriod switch
        {
            "weekly" => (now.Date.AddDays(-6), now.Date.AddDays(-13), 7),
            "yearly" => (new DateTime(now.Year, 1, 1, 0, 0, 0, DateTimeKind.Utc), new DateTime(now.Year - 1, 1, 1, 0, 0, 0, DateTimeKind.Utc), 12),
            _ => (now.Date.AddDays(-29), now.Date.AddDays(-59), 6)
        };

        var entries = await db.FinancialLedgerEntries.AsNoTracking()
            .Where(e => e.OccurredAtUtc >= prevStart)
            .ToListAsync(ct);

        var currentEntries = entries.Where(e => e.OccurredAtUtc >= currentStart).ToList();
        var prevEntries = entries.Where(e => e.OccurredAtUtc < currentStart).ToList();

        var totalRevenue = currentEntries.Where(e => e.EntryType == LedgerEntryType.Income).Sum(e => e.Amount);
        var totalExpenses = currentEntries.Where(e => e.EntryType == LedgerEntryType.Expense).Sum(e => e.Amount);
        var netProfit = totalRevenue - totalExpenses;

        var prevRevenue = prevEntries.Where(e => e.EntryType == LedgerEntryType.Income).Sum(e => e.Amount);
        var prevExpenses = prevEntries.Where(e => e.EntryType == LedgerEntryType.Expense).Sum(e => e.Amount);
        var prevProfit = prevRevenue - prevExpenses;

        var allIncome = await db.FinancialLedgerEntries.AsNoTracking()
            .Where(e => e.EntryType == LedgerEntryType.Income)
            .SumAsync(e => e.Amount - e.PaidAmount, ct);
        var allCustomerPayments = await db.FinancialLedgerEntries.AsNoTracking()
            .Where(e => e.EntryType == LedgerEntryType.CustomerPayment)
            .SumAsync(e => e.Amount, ct);
        var allPayables = await db.FinancialLedgerEntries.AsNoTracking()
            .Where(e => e.EntryType == LedgerEntryType.PurchasePayable)
            .SumAsync(e => e.Amount, ct);
        var allSupplierPayments = await db.FinancialLedgerEntries.AsNoTracking()
            .Where(e => e.EntryType == LedgerEntryType.SupplierPayment)
            .SumAsync(e => e.Amount, ct);

        var series = BuildSeries(normalizedPeriod, currentStart, bucketCount, currentEntries);

        return Result.Success(new FinanceOverviewDto(
            normalizedPeriod,
            totalRevenue,
            totalExpenses,
            netProfit,
            Math.Max(0m, allIncome - allCustomerPayments),
            Math.Max(0m, allPayables - allSupplierPayments),
            ComputeChangePercent(totalRevenue, prevRevenue),
            ComputeChangePercent(totalExpenses, prevExpenses),
            ComputeChangePercent(netProfit, prevProfit),
            series));
    }

    public async Task<Result<PagedResponse<ExpenseDto>>> GetExpensesAsync(
        string? category,
        string? search,
        int page,
        int pageSize,
        CancellationToken ct = default)
    {
        tenantContext.EnsureTenantId();
        page = Math.Max(1, page);
        pageSize = Math.Clamp(pageSize, 1, 200);

        var query = db.ExpenseRecords.AsNoTracking();
        if (!string.IsNullOrWhiteSpace(category))
            query = query.Where(e => e.Category.ToLower() == category.Trim().ToLower());
        if (!string.IsNullOrWhiteSpace(search))
        {
            var term = search.Trim().ToLowerInvariant();
            query = query.Where(e => e.Description.ToLower().Contains(term) || e.ReferenceNumber.ToLower().Contains(term));
        }

        var total = await query.CountAsync(ct);
        var items = await query.OrderByDescending(e => e.ExpenseDate).Skip((page - 1) * pageSize).Take(pageSize).ToListAsync(ct);

        return Result.Success(new PagedResponse<ExpenseDto>(items.Select(MapExpense).ToList(), total, page, pageSize));
    }

    public async Task<Result<ExpenseDto>> CreateExpenseAsync(CreateExpenseRequest request, CancellationToken ct = default)
    {
        var tenantId = tenantContext.EnsureTenantId();
        var refNumber = $"EXP-{DateTime.UtcNow:yyyyMMdd}-{RandomNumberGenerator.GetInt32(1000, 9999)}";

        var expense = new ExpenseRecord
        {
            TenantId = tenantId,
            Category = request.Category.Trim(),
            Description = request.Description.Trim(),
            Amount = Math.Round(request.Amount, 2),
            PaymentMethod = request.PaymentMethod.Trim(),
            ReferenceNumber = refNumber,
            ExpenseDate = request.ExpenseDate
        };

        db.ExpenseRecords.Add(expense);
        db.FinancialLedgerEntries.Add(new FinancialLedgerEntry
        {
            TenantId = tenantId,
            EntryType = LedgerEntryType.Expense,
            Amount = expense.Amount,
            PaidAmount = expense.Amount,
            Counterparty = expense.Category,
            PaymentMethod = expense.PaymentMethod,
            ReferenceNumber = refNumber,
            Notes = expense.Description,
            OccurredAtUtc = expense.ExpenseDate.ToDateTime(TimeOnly.MinValue, DateTimeKind.Utc)
        });

        await db.SaveChangesAsync(ct);
        return Result.Success(MapExpense(expense));
    }

    public async Task<Result> DeleteExpenseAsync(Guid id, CancellationToken ct = default)
    {
        tenantContext.EnsureTenantId();
        var expense = await db.ExpenseRecords.FirstOrDefaultAsync(e => e.Id == id, ct);
        if (expense is null)
            return Result.Failure(Error.NotFound("finance.expense_not_found", "Expense record not found."));

        expense.IsDeleted = true;
        expense.DeletedAtUtc = DateTime.UtcNow;
        await db.SaveChangesAsync(ct);
        return Result.Success();
    }

    public async Task<Result<PagedResponse<LedgerEntryDto>>> GetLedgerAsync(
        string? entryType,
        int page,
        int pageSize,
        CancellationToken ct = default)
    {
        tenantContext.EnsureTenantId();
        page = Math.Max(1, page);
        pageSize = Math.Clamp(pageSize, 1, 200);

        var query = db.FinancialLedgerEntries.AsNoTracking();
        if (!string.IsNullOrWhiteSpace(entryType) && Enum.TryParse<LedgerEntryType>(entryType, true, out var parsed))
            query = query.Where(e => e.EntryType == parsed);

        var total = await query.CountAsync(ct);
        var items = await query.OrderByDescending(e => e.OccurredAtUtc).Skip((page - 1) * pageSize).Take(pageSize).ToListAsync(ct);

        return Result.Success(new PagedResponse<LedgerEntryDto>(items.Select(MapLedger).ToList(), total, page, pageSize));
    }

    public async Task<Result<LedgerEntryDto>> RecordPaymentAsync(RecordPaymentRequest request, CancellationToken ct = default)
    {
        var tenantId = tenantContext.EnsureTenantId();
        var type = string.Equals(request.PaymentDirection, "SupplierPayment", StringComparison.OrdinalIgnoreCase)
            ? LedgerEntryType.SupplierPayment
            : LedgerEntryType.CustomerPayment;

        var entry = new FinancialLedgerEntry
        {
            TenantId = tenantId,
            EntryType = type,
            Amount = Math.Round(request.Amount, 2),
            PaidAmount = Math.Round(request.Amount, 2),
            Counterparty = request.Counterparty.Trim(),
            PaymentMethod = request.PaymentMethod.Trim(),
            ReferenceNumber = request.ReferenceNumber.Trim(),
            Notes = request.Notes?.Trim() ?? string.Empty
        };

        db.FinancialLedgerEntries.Add(entry);
        await db.SaveChangesAsync(ct);
        return Result.Success(MapLedger(entry));
    }

    public async Task<Result> RecordSaleAsync(InternalSaleFinanceRequest request, CancellationToken ct = default)
    {
        var tenantId = tenantContext.EnsureTenantId();
        db.FinancialLedgerEntries.Add(new FinancialLedgerEntry
        {
            TenantId = tenantId,
            EntryType = LedgerEntryType.Income,
            Amount = Math.Round(request.GrandTotal, 2),
            PaidAmount = Math.Round(request.AmountPaid, 2),
            Counterparty = request.CustomerName.Trim(),
            PaymentMethod = request.PaymentMethod.Trim(),
            ReferenceNumber = request.InvoiceNumber,
            Notes = "POS sale revenue"
        });
        await db.SaveChangesAsync(ct);
        return Result.Success();
    }

    public async Task<Result> RecordPurchaseAsync(InternalPurchaseFinanceRequest request, CancellationToken ct = default)
    {
        var tenantId = tenantContext.EnsureTenantId();
        db.FinancialLedgerEntries.Add(new FinancialLedgerEntry
        {
            TenantId = tenantId,
            EntryType = LedgerEntryType.PurchasePayable,
            Amount = Math.Round(request.TotalAmount, 2),
            PaidAmount = 0m,
            Counterparty = request.SupplierName.Trim(),
            PaymentMethod = "Credit",
            ReferenceNumber = request.PoNumber,
            Notes = "Purchase order goods received"
        });
        await db.SaveChangesAsync(ct);
        return Result.Success();
    }

    private static List<FinanceTrendPointDto> BuildSeries(
        string period,
        DateTime startUtc,
        int bucketCount,
        IReadOnlyList<FinancialLedgerEntry> entries)
    {
        var result = new List<FinanceTrendPointDto>(bucketCount);
        for (var i = 0; i < bucketCount; i++)
        {
            DateTime bStart;
            DateTime bEnd;
            string label;

            if (period == "weekly")
            {
                bStart = startUtc.AddDays(i);
                bEnd = bStart.AddDays(1);
                label = bStart.ToString("ddd", CultureInfo.InvariantCulture);
            }
            else if (period == "yearly")
            {
                bStart = startUtc.AddMonths(i);
                bEnd = bStart.AddMonths(1);
                label = bStart.ToString("MMM", CultureInfo.InvariantCulture);
            }
            else
            {
                bStart = startUtc.AddDays(i * 5);
                bEnd = bStart.AddDays(5);
                label = bStart.ToString("dd MMM", CultureInfo.InvariantCulture);
            }

            var slice = entries.Where(e => e.OccurredAtUtc >= bStart && e.OccurredAtUtc < bEnd).ToList();
            var rev = slice.Where(e => e.EntryType == LedgerEntryType.Income).Sum(e => e.Amount);
            var exp = slice.Where(e => e.EntryType == LedgerEntryType.Expense).Sum(e => e.Amount);
            result.Add(new FinanceTrendPointDto(label, rev, exp, rev - exp));
        }

        return result;
    }

    private static decimal ComputeChangePercent(decimal current, decimal previous)
    {
        if (previous == 0m) return current > 0m ? 100m : 0m;
        return Math.Round(((current - previous) / Math.Abs(previous)) * 100m, 1);
    }

    private static ExpenseDto MapExpense(ExpenseRecord e) => new(
        e.Id, e.TenantId, e.Category, e.Description, e.Amount, e.PaymentMethod, e.ReferenceNumber, e.ExpenseDate, e.CreatedAtUtc);

    private static LedgerEntryDto MapLedger(FinancialLedgerEntry l) => new(
        l.Id, l.EntryType.ToString(), l.Amount, l.PaidAmount, l.Counterparty, l.PaymentMethod, l.ReferenceNumber, l.Notes, l.OccurredAtUtc);
}

public static class DependencyInjection
{
    public static IServiceCollection AddFinanceManagementInfrastructure(
        this IServiceCollection services,
        IConfiguration configuration)
    {
        var connectionString = configuration.GetConnectionString("FinanceManagementDb")
            ?? configuration.GetConnectionString("DefaultConnection")
            ?? "Host=localhost;Port=5432;Database=eclinic_erp;Username=postgres;Password=postgres";

        services.AddDbContext<FinanceManagementDbContext>(options =>
            options.UseNpgsql(connectionString, npgsql =>
                npgsql.MigrationsHistoryTable("__EFMigrationsHistory", FinanceManagementDbContext.SchemaName)));

        services.AddEClinicInternalClients(configuration);
        services.AddScoped<IFinanceService, FinanceService>();
        services.AddFinanceManagementApplication();
        return services;
    }
}
