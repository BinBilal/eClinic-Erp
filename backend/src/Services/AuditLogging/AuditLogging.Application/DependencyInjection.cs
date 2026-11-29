using System.Text.RegularExpressions;
using eClinic.AuditLogging.Contracts;
using eClinic.SharedContracts.Events;
using eClinic.SharedContracts.Tenancy;
using eClinic.SharedKernel.Results;
using FluentValidation;
using Microsoft.Extensions.DependencyInjection;

namespace eClinic.AuditLogging.Application;

public interface IAuditService
{
    Task<Result<PagedResponse<AuditTrailEntryDto>>> GetLogsAsync(
        string? module,
        string? action,
        string? search,
        DateTime? fromUtc,
        DateTime? toUtc,
        int page,
        int pageSize,
        CancellationToken ct = default);

    Task<Result<IReadOnlyList<RecentActionDto>>> GetRecentActionsAsync(int limit = 10, CancellationToken ct = default);

    Task<Result<AuditTrailEntryDto>> RecordInternalAsync(AuditEventMessage message, CancellationToken ct = default);
}

public static partial class AuditSanitizer
{
    [GeneratedRegex(@"(?i)(password|temporarypassword|secret|token|signingkey|authorization)\s*[:=]\s*[^\s,;]+", RegexOptions.Compiled)]
    private static partial Regex SensitiveKeyValuePattern();

    [GeneratedRegex(@"(?i)bearer\s+[A-Za-z0-9\-._~+/]+=*", RegexOptions.Compiled)]
    private static partial Regex BearerTokenPattern();

    public static string SanitizeText(string? input, int maxLength = 800)
    {
        if (string.IsNullOrWhiteSpace(input))
            return string.Empty;

        var redacted = SensitiveKeyValuePattern().Replace(input.Trim(), "$1=[REDACTED]");
        redacted = BearerTokenPattern().Replace(redacted, "Bearer [REDACTED]");
        return redacted.Length <= maxLength ? redacted : redacted[..maxLength];
    }
}

public sealed class AuditEventMessageValidator : AbstractValidator<AuditEventMessage>
{
    public AuditEventMessageValidator()
    {
        RuleFor(x => x.Module).NotEmpty().MaximumLength(80);
        RuleFor(x => x.Action).NotEmpty().MaximumLength(80);
        RuleFor(x => x.Resource).NotEmpty().MaximumLength(80);
        RuleFor(x => x.Scope).NotEmpty().MaximumLength(40);
    }
}

public static class DependencyInjection
{
    public static IServiceCollection AddAuditLoggingApplication(this IServiceCollection services)
    {
        services.AddValidatorsFromAssembly(typeof(DependencyInjection).Assembly);
        return services;
    }
}
