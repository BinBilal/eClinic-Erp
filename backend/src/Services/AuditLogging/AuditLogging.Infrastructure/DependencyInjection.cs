using eClinic.AuditLogging.Application;
using eClinic.AuditLogging.Contracts;
using eClinic.AuditLogging.Domain.Entities;
using eClinic.AuditLogging.Infrastructure.Persistence;
using eClinic.SharedContracts.Events;
using eClinic.SharedContracts.Tenancy;
using eClinic.SharedKernel.Results;
using eClinic.SharedKernel.Tenancy;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;

namespace eClinic.AuditLogging.Infrastructure;

public sealed class AuditService(
    AuditLoggingDbContext db,
    ITenantContext tenantContext) : IAuditService
{
    public async Task<Result<PagedResponse<AuditTrailEntryDto>>> GetLogsAsync(
        string? module,
        string? action,
        string? search,
        DateTime? fromUtc,
        DateTime? toUtc,
        int page,
        int pageSize,
        CancellationToken ct = default)
    {
        if (!tenantContext.IsAuthenticated || (!tenantContext.IsSuperAdmin && !tenantContext.HasTenant))
            return Result.Failure<PagedResponse<AuditTrailEntryDto>>(
                Error.Forbidden("audit.scope_required", "Valid platform or tenant scope is required."));

        page = Math.Max(1, page);
        pageSize = Math.Clamp(pageSize, 1, 200);

        var query = db.AuditTrailEntries.AsNoTracking();

        if (!string.IsNullOrWhiteSpace(module))
        {
            var m = module.Trim();
            query = query.Where(a => a.Module == m);
        }

        if (!string.IsNullOrWhiteSpace(action))
        {
            var act = action.Trim();
            query = query.Where(a => a.Action == act);
        }

        if (!string.IsNullOrWhiteSpace(search))
        {
            var s = search.Trim().ToLowerInvariant();
            query = query.Where(a =>
                a.ActorEmail.ToLower().Contains(s) ||
                a.Resource.ToLower().Contains(s) ||
                a.Description.ToLower().Contains(s));
        }

        if (fromUtc.HasValue)
            query = query.Where(a => a.TimestampUtc >= fromUtc.Value);

        if (toUtc.HasValue)
            query = query.Where(a => a.TimestampUtc <= toUtc.Value);

        var total = await query.CountAsync(ct);
        var items = await query
            .OrderByDescending(a => a.TimestampUtc)
            .Skip((page - 1) * pageSize)
            .Take(pageSize)
            .Select(a => new AuditTrailEntryDto(
                a.Id, a.TenantId, a.Scope, a.ActorUserId, a.ActorEmail, a.ActorRole,
                a.Module, a.Action, a.Resource, a.ResourceId, a.Description, a.TimestampUtc))
            .ToListAsync(ct);

        return Result.Success(new PagedResponse<AuditTrailEntryDto>(items, total, page, pageSize));
    }

    public async Task<Result<IReadOnlyList<RecentActionDto>>> GetRecentActionsAsync(int limit = 10, CancellationToken ct = default)
    {
        if (!tenantContext.IsAuthenticated || (!tenantContext.IsSuperAdmin && !tenantContext.HasTenant))
            return Result.Failure<IReadOnlyList<RecentActionDto>>(
                Error.Forbidden("audit.scope_required", "Valid platform or tenant scope is required."));

        var bounded = Math.Clamp(limit, 1, 50);
        var items = await db.AuditTrailEntries
            .AsNoTracking()
            .OrderByDescending(a => a.TimestampUtc)
            .Take(bounded)
            .Select(a => new RecentActionDto(
                a.Id, a.Module, a.Action, a.Resource, a.ActorEmail, a.Description, a.TimestampUtc))
            .ToListAsync(ct);

        return Result.Success<IReadOnlyList<RecentActionDto>>(items);
    }

    public async Task<Result<AuditTrailEntryDto>> RecordInternalAsync(AuditEventMessage message, CancellationToken ct = default)
    {
        var normalizedScope = string.IsNullOrWhiteSpace(message.Scope)
            ? (message.TenantId.HasValue ? "tenant" : "super_admin")
            : message.Scope.Trim().ToLowerInvariant();

        var entry = new AuditTrailEntry
        {
            TenantId = message.TenantId,
            Scope = normalizedScope,
            ActorUserId = message.ActorUserId,
            ActorEmail = AuditSanitizer.SanitizeText(message.ActorEmail, 180),
            ActorRole = AuditSanitizer.SanitizeText(message.ActorRole, 80),
            Module = AuditSanitizer.SanitizeText(message.Module, 80),
            Action = AuditSanitizer.SanitizeText(message.Action, 80),
            Resource = AuditSanitizer.SanitizeText(message.Resource, 80),
            ResourceId = AuditSanitizer.SanitizeText(message.ResourceId, 120),
            Description = AuditSanitizer.SanitizeText(message.Description, 800),
            TimestampUtc = message.TimestampUtc == default ? DateTime.UtcNow : message.TimestampUtc
        };

        db.AuditTrailEntries.Add(entry);
        await db.SaveChangesAsync(ct);

        return Result.Success(new AuditTrailEntryDto(
            entry.Id, entry.TenantId, entry.Scope, entry.ActorUserId, entry.ActorEmail,
            entry.ActorRole, entry.Module, entry.Action, entry.Resource, entry.ResourceId,
            entry.Description, entry.TimestampUtc));
    }
}

public static class DependencyInjection
{
    public static IServiceCollection AddAuditLoggingInfrastructure(
        this IServiceCollection services,
        IConfiguration configuration)
    {
        var connectionString = configuration.GetConnectionString("AuditLoggingDb")
            ?? configuration.GetConnectionString("DefaultConnection")
            ?? "Host=localhost;Port=5432;Database=eclinic_erp;Username=postgres;Password=postgres";

        services.AddDbContext<AuditLoggingDbContext>(options =>
            options.UseNpgsql(connectionString, npgsql =>
                npgsql.MigrationsHistoryTable("__EFMigrationsHistory", AuditLoggingDbContext.SchemaName)));

        services.AddScoped<IAuditService, AuditService>();
        services.AddAuditLoggingApplication();
        return services;
    }
}
