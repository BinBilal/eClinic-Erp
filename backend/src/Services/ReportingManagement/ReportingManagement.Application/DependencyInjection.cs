using eClinic.ReportingManagement.Contracts;
using eClinic.SharedContracts.Tenancy;
using eClinic.SharedKernel.Results;
using FluentValidation;
using Microsoft.Extensions.DependencyInjection;

namespace eClinic.ReportingManagement.Application;

public interface IReportingService
{
    Task<Result<IReadOnlyList<ReportDefinitionDto>>> GetCatalogAsync(CancellationToken ct = default);
    Task<Result<ReportSummaryDto>> GetSummaryAsync(string period, CancellationToken ct = default);
    Task<Result<ReportSummaryDto>> ExecuteReportAsync(ExecuteReportRequest request, CancellationToken ct = default);
    Task<Result<PagedResponse<ReportExecutionLogDto>>> GetExecutionHistoryAsync(int page, int pageSize, CancellationToken ct = default);
}

public interface IReportingAggregatorClient
{
    Task<PlatformReportMetricsDto> GetPlatformMetricsAsync(CancellationToken ct = default);
    Task<TenantReportMetricsDto> GetTenantMetricsAsync(string period, bool includeLaboratory, CancellationToken ct = default);
}

public sealed class ExecuteReportRequestValidator : AbstractValidator<ExecuteReportRequest>
{
    private static readonly HashSet<string> ValidPeriods = new(StringComparer.OrdinalIgnoreCase)
    {
        "weekly", "monthly", "yearly"
    };

    public ExecuteReportRequestValidator()
    {
        RuleFor(x => x.ReportCode).NotEmpty().MaximumLength(80);
        RuleFor(x => x.PeriodFilter)
            .NotEmpty()
            .Must(p => ValidPeriods.Contains(p.Trim()))
            .WithMessage("PeriodFilter must be weekly, monthly, or yearly.");
    }
}

public static class DependencyInjection
{
    public static IServiceCollection AddReportingManagementApplication(this IServiceCollection services)
    {
        services.AddValidatorsFromAssembly(typeof(DependencyInjection).Assembly);
        return services;
    }
}
