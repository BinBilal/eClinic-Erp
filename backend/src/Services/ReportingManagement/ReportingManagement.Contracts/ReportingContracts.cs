namespace eClinic.ReportingManagement.Contracts;

public sealed record ReportDefinitionDto(
    string Code,
    string Title,
    string Category,
    string Scope,
    string Description,
    IReadOnlyList<string> SupportedPeriods);

public sealed record ExecuteReportRequest(
    string ReportCode,
    string PeriodFilter = "monthly");

public sealed record ReportExecutionLogDto(
    Guid Id,
    Guid? TenantId,
    string Scope,
    string ReportCode,
    string ReportTitle,
    string PeriodFilter,
    string RequestedByEmail,
    DateTime ExecutedAtUtc);

public sealed record PlatformReportMetricsDto(
    int TotalApplications,
    int PendingApplications,
    int ApprovedApplications,
    int RejectedApplications,
    int ActivePharmacyTenants,
    int ActivePharmaceuticalTenants,
    int SuspendedTenants);

public sealed record TenantReportMetricsDto(
    decimal TotalRevenue,
    decimal TotalExpenses,
    decimal NetProfit,
    decimal TotalReceivables,
    decimal TotalPayables,
    int TotalProductsInStock,
    int LowStockCount,
    int ExpiringSoonCount,
    int ExpiredCount,
    int RecentSalesCount,
    decimal RecentSalesTotal,
    int LabTotalTests,
    int LabCompletedTests,
    int LabPendingTests);

public sealed record ReportSummaryDto(
    string Scope,
    string Period,
    DateTime GeneratedAtUtc,
    PlatformReportMetricsDto? Platform,
    TenantReportMetricsDto? Tenant,
    IReadOnlyList<ReportDefinitionDto> AvailableReports);
