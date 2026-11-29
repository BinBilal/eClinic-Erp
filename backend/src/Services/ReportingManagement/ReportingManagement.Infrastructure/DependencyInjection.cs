using System.Net.Http.Json;
using eClinic.ReportingManagement.Application;
using eClinic.ReportingManagement.Contracts;
using eClinic.ReportingManagement.Domain.Entities;
using eClinic.ReportingManagement.Infrastructure.Persistence;
using eClinic.ServiceDefaults;
using eClinic.SharedContracts.Events;
using eClinic.SharedContracts.Tenancy;
using eClinic.SharedKernel.Results;
using eClinic.SharedKernel.Tenancy;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;

namespace eClinic.ReportingManagement.Infrastructure;

internal sealed record PlatformDashboardEnvelope(
    int TotalApplications,
    int PendingApplications,
    int ApprovedApplications,
    int RejectedApplications,
    int ActivePharmacyTenants,
    int ActivePharmaceuticalTenants,
    int SuspendedTenants);

internal sealed record FinanceOverviewEnvelope(
    string Period,
    decimal TotalRevenue,
    decimal TotalExpenses,
    decimal NetProfit,
    decimal TotalReceivables,
    decimal TotalPayables);

internal sealed record InventoryStockItemEnvelope(
    Guid ProductId,
    string ProductName,
    int TotalQuantityOnHand,
    int AvailableNonExpiredQuantity,
    int MinimumStockLevel,
    bool IsLowStock,
    DateOnly? NearestExpiryDate);

internal sealed record InventoryBatchRowEnvelope(Guid Id, string ExpiryStatus);
internal sealed record SalesRowEnvelope(Guid Id, decimal GrandTotal, string PaymentStatus);
internal sealed record LabTestRowEnvelope(Guid Id, string Status);

public sealed class HttpReportingAggregatorClient(
    IHttpClientFactory httpClientFactory,
    ILogger<HttpReportingAggregatorClient> logger) : IReportingAggregatorClient
{
    public async Task<PlatformReportMetricsDto> GetPlatformMetricsAsync(CancellationToken ct = default)
    {
        try
        {
            var client = httpClientFactory.CreateClient("Reporting.PlatformAdministration");
            var res = await client.GetFromJsonAsync<ApiResponse<PlatformDashboardEnvelope>>("/api/platform/dashboard", ct);
            if (res?.Success == true && res.Data is not null)
            {
                return new PlatformReportMetricsDto(
                    res.Data.TotalApplications,
                    res.Data.PendingApplications,
                    res.Data.ApprovedApplications,
                    res.Data.RejectedApplications,
                    res.Data.ActivePharmacyTenants,
                    res.Data.ActivePharmaceuticalTenants,
                    res.Data.SuspendedTenants);
            }
        }
        catch (Exception ex)
        {
            logger.LogWarning(ex, "Unable to aggregate platform metrics from PlatformAdministration.");
        }

        return new PlatformReportMetricsDto(0, 0, 0, 0, 0, 0, 0);
    }

    public async Task<TenantReportMetricsDto> GetTenantMetricsAsync(string period, bool includeLaboratory, CancellationToken ct = default)
    {
        decimal totalRevenue = 0, totalExpenses = 0, netProfit = 0, totalReceivables = 0, totalPayables = 0;
        int totalProductsInStock = 0, lowStockCount = 0, expiringSoonCount = 0, expiredCount = 0;
        int recentSalesCount = 0;
        decimal recentSalesTotal = 0;
        int labTotalTests = 0, labCompletedTests = 0, labPendingTests = 0;

        try
        {
            var finClient = httpClientFactory.CreateClient("Reporting.FinanceManagement");
            var finRes = await finClient.GetFromJsonAsync<ApiResponse<FinanceOverviewEnvelope>>($"/api/finance/overview?period={Uri.EscapeDataString(period)}", ct);
            if (finRes?.Success == true && finRes.Data is not null)
            {
                totalRevenue = finRes.Data.TotalRevenue;
                totalExpenses = finRes.Data.TotalExpenses;
                netProfit = finRes.Data.NetProfit;
                totalReceivables = finRes.Data.TotalReceivables;
                totalPayables = finRes.Data.TotalPayables;
            }
        }
        catch (Exception ex)
        {
            logger.LogWarning(ex, "Unable to aggregate finance metrics from FinanceManagement.");
        }

        try
        {
            var invClient = httpClientFactory.CreateClient("Reporting.InventoryManagement");
            var invRes = await invClient.GetFromJsonAsync<ApiResponse<IReadOnlyList<InventoryStockItemEnvelope>>>("/api/inventory/stock", ct);
            if (invRes?.Success == true && invRes.Data is not null)
            {
                totalProductsInStock = invRes.Data.Count;
                lowStockCount = invRes.Data.Count(i => i.IsLowStock);
            }

            var expSoonRes = await invClient.GetFromJsonAsync<ApiResponse<PagedResponse<InventoryBatchRowEnvelope>>>("/api/inventory/batches?expiringWithinDays=60&page=1&pageSize=1", ct);
            if (expSoonRes?.Success == true && expSoonRes.Data is not null)
                expiringSoonCount = expSoonRes.Data.TotalCount;

            var expiredRes = await invClient.GetFromJsonAsync<ApiResponse<PagedResponse<InventoryBatchRowEnvelope>>>("/api/inventory/batches?expiredOnly=true&page=1&pageSize=1", ct);
            if (expiredRes?.Success == true && expiredRes.Data is not null)
                expiredCount = expiredRes.Data.TotalCount;
        }
        catch (Exception ex)
        {
            logger.LogWarning(ex, "Unable to aggregate inventory metrics from InventoryManagement.");
        }

        try
        {
            var salesClient = httpClientFactory.CreateClient("Reporting.SalesManagement");
            var salesRes = await salesClient.GetFromJsonAsync<ApiResponse<PagedResponse<SalesRowEnvelope>>>("/api/sales?page=1&pageSize=100", ct);
            if (salesRes?.Success == true && salesRes.Data is not null)
            {
                var nonVoid = salesRes.Data.Items.Where(s => !string.Equals(s.PaymentStatus, "Voided", StringComparison.OrdinalIgnoreCase)).ToList();
                recentSalesCount = salesRes.Data.TotalCount;
                recentSalesTotal = nonVoid.Sum(s => s.GrandTotal);
            }
        }
        catch (Exception ex)
        {
            logger.LogWarning(ex, "Unable to aggregate sales metrics from SalesManagement.");
        }

        if (includeLaboratory)
        {
            try
            {
                var labClient = httpClientFactory.CreateClient("Reporting.LaboratoryManagement");
                var labRes = await labClient.GetFromJsonAsync<ApiResponse<PagedResponse<LabTestRowEnvelope>>>("/api/laboratory/tests?page=1&pageSize=100", ct);
                if (labRes?.Success == true && labRes.Data is not null)
                {
                    labTotalTests = labRes.Data.TotalCount;
                    labCompletedTests = labRes.Data.Items.Count(t =>
                        string.Equals(t.Status, "Answered", StringComparison.OrdinalIgnoreCase) ||
                        string.Equals(t.Status, "Completed", StringComparison.OrdinalIgnoreCase) ||
                        string.Equals(t.Status, "Shared", StringComparison.OrdinalIgnoreCase));
                    labPendingTests = labRes.Data.Items.Count(t =>
                        string.Equals(t.Status, "Pending", StringComparison.OrdinalIgnoreCase) ||
                        string.Equals(t.Status, "InProgress", StringComparison.OrdinalIgnoreCase));
                }
            }
            catch (Exception ex)
            {
                logger.LogWarning(ex, "Unable to aggregate laboratory metrics from LaboratoryManagement.");
            }
        }

        return new TenantReportMetricsDto(
            totalRevenue,
            totalExpenses,
            netProfit,
            totalReceivables,
            totalPayables,
            totalProductsInStock,
            lowStockCount,
            expiringSoonCount,
            expiredCount,
            recentSalesCount,
            recentSalesTotal,
            labTotalTests,
            labCompletedTests,
            labPendingTests);
    }
}

public sealed class ReportingService(
    ReportingManagementDbContext db,
    ITenantContext tenantContext,
    IReportingAggregatorClient aggregatorClient,
    IAuditEventClient auditClient,
    ICurrentUser? currentUser = null) : IReportingService
{
    private static readonly IReadOnlyList<string> StandardPeriods = ["weekly", "monthly", "yearly"];

    private static readonly IReadOnlyList<ReportDefinitionDto> PlatformReports =
    [
        new("PLATFORM_APPLICATIONS", "Business Applications & Onboarding Report", "Governance", "super_admin", "Tracks pending, approved, and rejected Pharmacy and Pharmaceutical onboarding applications.", StandardPeriods),
        new("PLATFORM_TENANTS", "Active Tenants & Compliance Summary", "Governance", "super_admin", "Tracks active Pharmacy and Pharmaceutical organizations and suspended accounts across MI'AH ICT Solutions.", StandardPeriods)
    ];

    private static readonly IReadOnlyList<ReportDefinitionDto> PharmacyReports =
    [
        new("PHARMACY_FINANCE", "Pharmacy Revenue, Expense & Net Profit Report", "Finance", "pharmacy", "Summarizes pharmacy POS revenue, operating expenses, receivables, and net profit.", StandardPeriods),
        new("PHARMACY_INVENTORY_EXPIRY", "Inventory Stock & Batch Expiry Report", "Inventory", "pharmacy", "Highlights low-stock items, FEFO batch levels, near-expiry alerts, and expired batches.", StandardPeriods),
        new("PHARMACY_SALES", "POS Sales & Invoice Collection Report", "Sales", "pharmacy", "Summarizes pharmacy sales invoices, collections, and outstanding balances.", StandardPeriods),
        new("PHARMACY_LAB_SUMMARY", "Laboratory Test Turnaround & Reporting Summary", "Laboratory", "pharmacy", "Summarizes registered lab tests, completed diagnostic reports, and pending samples.", StandardPeriods)
    ];

    private static readonly IReadOnlyList<ReportDefinitionDto> PharmaceuticalReports =
    [
        new("PHARMA_FINANCE", "Pharmaceutical Wholesale Financial Report", "Finance", "pharmaceutical", "Summarizes wholesale revenue, expenses, supplier payables, and customer receivables.", StandardPeriods),
        new("PHARMA_INVENTORY_EXPIRY", "Warehouse Stock & Batch Expiry Report", "Inventory", "pharmaceutical", "Monitors warehouse batch stock levels, near-expiry batches, and low-stock products.", StandardPeriods),
        new("PHARMA_B2B_SALES", "B2B Supply Orders & Receivables Report", "Sales", "pharmaceutical", "Summarizes wholesale invoices issued to pharmacies and collection status.", StandardPeriods)
    ];

    public Task<Result<IReadOnlyList<ReportDefinitionDto>>> GetCatalogAsync(CancellationToken ct = default)
    {
        if (!tenantContext.IsAuthenticated || (!tenantContext.IsSuperAdmin && !tenantContext.HasTenant))
            return Task.FromResult(Result.Failure<IReadOnlyList<ReportDefinitionDto>>(
                Error.Forbidden("reports.scope_required", "Valid platform or tenant scope is required.")));

        var catalog = ResolveCatalogForCaller();
        return Task.FromResult(Result.Success(catalog));
    }

    public async Task<Result<ReportSummaryDto>> GetSummaryAsync(string period, CancellationToken ct = default)
    {
        if (!tenantContext.IsAuthenticated || (!tenantContext.IsSuperAdmin && !tenantContext.HasTenant))
            return Result.Failure<ReportSummaryDto>(
                Error.Forbidden("reports.scope_required", "Valid platform or tenant scope is required."));

        var normalizedPeriod = NormalizePeriod(period);
        var scope = ResolveScopeKey();
        var catalog = ResolveCatalogForCaller();

        if (tenantContext.IsSuperAdmin)
        {
            var platformMetrics = await aggregatorClient.GetPlatformMetricsAsync(ct);
            return Result.Success(new ReportSummaryDto(
                scope,
                normalizedPeriod,
                DateTime.UtcNow,
                platformMetrics,
                null,
                catalog));
        }

        var includeLab = string.Equals(tenantContext.TenantType, TenantType.Pharmacy.ToString(), StringComparison.OrdinalIgnoreCase);
        var tenantMetrics = await aggregatorClient.GetTenantMetricsAsync(normalizedPeriod, includeLab, ct);
        return Result.Success(new ReportSummaryDto(
            scope,
            normalizedPeriod,
            DateTime.UtcNow,
            null,
            tenantMetrics,
            catalog));
    }

    public async Task<Result<ReportSummaryDto>> ExecuteReportAsync(ExecuteReportRequest request, CancellationToken ct = default)
    {
        if (!tenantContext.IsAuthenticated || (!tenantContext.IsSuperAdmin && !tenantContext.HasTenant))
            return Result.Failure<ReportSummaryDto>(
                Error.Forbidden("reports.scope_required", "Valid platform or tenant scope is required."));

        var catalog = ResolveCatalogForCaller();
        var definition = catalog.FirstOrDefault(r => string.Equals(r.Code, request.ReportCode.Trim(), StringComparison.OrdinalIgnoreCase));
        if (definition is null)
            return Result.Failure<ReportSummaryDto>(
                Error.NotFound("reports.unknown_code", $"Report '{request.ReportCode}' is not available in your workspace scope."));

        var summaryResult = await GetSummaryAsync(request.PeriodFilter, ct);
        if (summaryResult.IsFailure)
            return summaryResult;

        var scope = ResolveScopeKey();
        Guid? effectiveTenantId = tenantContext.IsSuperAdmin ? null : tenantContext.EnsureTenantId();

        var log = new ReportExecutionLog
        {
            TenantId = effectiveTenantId,
            Scope = scope,
            ReportCode = definition.Code,
            ReportTitle = definition.Title,
            PeriodFilter = NormalizePeriod(request.PeriodFilter),
            RequestedByUserId = currentUser?.UserId,
            RequestedByEmail = currentUser?.Email ?? string.Empty,
            ExecutedAtUtc = DateTime.UtcNow
        };

        db.ReportExecutionLogs.Add(log);
        await db.SaveChangesAsync(ct);

        await auditClient.PublishAsync(new AuditEventMessage(
            effectiveTenantId,
            scope,
            currentUser?.UserId,
            currentUser?.Email ?? string.Empty,
            tenantContext.IsSuperAdmin ? "SuperAdmin" : tenantContext.TenantType,
            "ReportingManagement",
            "ReportExecuted",
            "ReportExecutionLog",
            log.Id.ToString(),
            $"Executed report {definition.Code} ({log.PeriodFilter}).",
            DateTime.UtcNow), ct);

        return summaryResult;
    }

    public async Task<Result<PagedResponse<ReportExecutionLogDto>>> GetExecutionHistoryAsync(int page, int pageSize, CancellationToken ct = default)
    {
        if (!tenantContext.IsAuthenticated || (!tenantContext.IsSuperAdmin && !tenantContext.HasTenant))
            return Result.Failure<PagedResponse<ReportExecutionLogDto>>(
                Error.Forbidden("reports.scope_required", "Valid platform or tenant scope is required."));

        page = Math.Max(1, page);
        pageSize = Math.Clamp(pageSize, 1, 200);

        var query = db.ReportExecutionLogs.AsNoTracking();
        var total = await query.CountAsync(ct);
        var items = await query
            .OrderByDescending(r => r.ExecutedAtUtc)
            .Skip((page - 1) * pageSize)
            .Take(pageSize)
            .Select(r => new ReportExecutionLogDto(
                r.Id, r.TenantId, r.Scope, r.ReportCode, r.ReportTitle, r.PeriodFilter, r.RequestedByEmail, r.ExecutedAtUtc))
            .ToListAsync(ct);

        return Result.Success(new PagedResponse<ReportExecutionLogDto>(items, total, page, pageSize));
    }

    private string ResolveScopeKey()
    {
        if (tenantContext.IsSuperAdmin)
            return "super_admin";

        return string.Equals(tenantContext.TenantType, TenantType.Pharmaceutical.ToString(), StringComparison.OrdinalIgnoreCase)
            ? "pharmaceutical"
            : "pharmacy";
    }

    private IReadOnlyList<ReportDefinitionDto> ResolveCatalogForCaller()
    {
        if (tenantContext.IsSuperAdmin)
            return PlatformReports;

        return string.Equals(tenantContext.TenantType, TenantType.Pharmaceutical.ToString(), StringComparison.OrdinalIgnoreCase)
            ? PharmaceuticalReports
            : PharmacyReports;
    }

    private static string NormalizePeriod(string? period)
    {
        var normalized = (period ?? "monthly").Trim().ToLowerInvariant();
        return normalized is "weekly" or "monthly" or "yearly" ? normalized : "monthly";
    }
}

public static class DependencyInjection
{
    public static IServiceCollection AddReportingManagementInfrastructure(
        this IServiceCollection services,
        IConfiguration configuration)
    {
        var connectionString = configuration.GetConnectionString("ReportingManagementDb")
            ?? configuration.GetConnectionString("DefaultConnection")
            ?? "Host=localhost;Port=5432;Database=eclinic_erp;Username=postgres;Password=postgres";

        services.AddDbContext<ReportingManagementDbContext>(options =>
            options.UseNpgsql(connectionString, npgsql =>
                npgsql.MigrationsHistoryTable("__EFMigrationsHistory", ReportingManagementDbContext.SchemaName)));

        services.AddEClinicInternalClients(configuration);
        var urls = configuration.GetSection("Services").Get<InternalServiceUrls>() ?? new InternalServiceUrls();

        services.AddHttpClient("Reporting.PlatformAdministration", c => { c.BaseAddress = new Uri(urls.PlatformAdministration); c.Timeout = TimeSpan.FromSeconds(15); })
            .AddHttpMessageHandler<ServiceForwardingHandler>();
        services.AddHttpClient("Reporting.FinanceManagement", c => { c.BaseAddress = new Uri(urls.FinanceManagement); c.Timeout = TimeSpan.FromSeconds(15); })
            .AddHttpMessageHandler<ServiceForwardingHandler>();
        services.AddHttpClient("Reporting.InventoryManagement", c => { c.BaseAddress = new Uri(urls.InventoryManagement); c.Timeout = TimeSpan.FromSeconds(15); })
            .AddHttpMessageHandler<ServiceForwardingHandler>();
        services.AddHttpClient("Reporting.SalesManagement", c => { c.BaseAddress = new Uri(urls.SalesManagement); c.Timeout = TimeSpan.FromSeconds(15); })
            .AddHttpMessageHandler<ServiceForwardingHandler>();
        services.AddHttpClient("Reporting.LaboratoryManagement", c => { c.BaseAddress = new Uri(urls.LaboratoryManagement); c.Timeout = TimeSpan.FromSeconds(15); })
            .AddHttpMessageHandler<ServiceForwardingHandler>();

        services.AddScoped<IReportingAggregatorClient, HttpReportingAggregatorClient>();
        services.AddScoped<IReportingService, ReportingService>();
        services.AddReportingManagementApplication();
        return services;
    }
}
