using eClinic.NotificationManagement.Application;
using eClinic.NotificationManagement.Contracts;
using eClinic.NotificationManagement.Domain.Entities;
using eClinic.NotificationManagement.Infrastructure.Persistence;
using eClinic.ServiceDefaults;
using eClinic.SharedContracts.Tenancy;
using eClinic.SharedKernel.Results;
using eClinic.SharedKernel.Tenancy;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;

namespace eClinic.NotificationManagement.Infrastructure;

public sealed class NotificationService(
    NotificationManagementDbContext db,
    ITenantContext tenantContext) : INotificationService
{
    public async Task<Result<PagedResponse<InAppNotificationDto>>> GetNotificationsAsync(
        bool unreadOnly,
        int page,
        int pageSize,
        CancellationToken ct = default)
    {
        if (!tenantContext.IsAuthenticated || (!tenantContext.IsSuperAdmin && !tenantContext.HasTenant))
            return Result.Failure<PagedResponse<InAppNotificationDto>>(Error.Forbidden("notifications.scope_required", "Valid platform or tenant scope is required."));

        page = Math.Max(1, page);
        pageSize = Math.Clamp(pageSize, 1, 200);

        var query = db.InAppNotifications.AsNoTracking();
        if (unreadOnly)
            query = query.Where(n => !n.IsRead);

        var total = await query.CountAsync(ct);
        var items = await query.OrderByDescending(n => n.CreatedAtUtc).Skip((page - 1) * pageSize).Take(pageSize)
            .Select(n => new InAppNotificationDto(
                n.Id, n.TenantId, n.TargetUserId, n.Title, n.Message,
                n.Severity, n.Category, n.IsRead, n.ReadAtUtc, n.CreatedAtUtc))
            .ToListAsync(ct);

        return Result.Success(new PagedResponse<InAppNotificationDto>(items, total, page, pageSize));
    }

    public async Task<Result<int>> GetUnreadCountAsync(CancellationToken ct = default)
    {
        if (!tenantContext.IsAuthenticated || (!tenantContext.IsSuperAdmin && !tenantContext.HasTenant))
            return Result.Failure<int>(Error.Forbidden("notifications.scope_required", "Valid platform or tenant scope is required."));

        var count = await db.InAppNotifications.CountAsync(n => !n.IsRead, ct);
        return Result.Success(count);
    }

    public async Task<Result<InAppNotificationDto>> CreateAsync(CreateInAppNotificationRequest request, CancellationToken ct = default)
    {
        if (!tenantContext.IsAuthenticated)
            return Result.Failure<InAppNotificationDto>(Error.Unauthorized("auth.unauthorized", "Authentication required."));

        // Enforce server-side scope: non-SuperAdmin can only create inside their own TenantId
        Guid? effectiveTenantId = tenantContext.IsSuperAdmin
            ? null
            : tenantContext.EnsureTenantId();

        var item = new InAppNotification
        {
            TenantId = effectiveTenantId,
            TargetUserId = request.TargetUserId,
            Title = request.Title.Trim(),
            Message = request.Message.Trim(),
            Severity = string.IsNullOrWhiteSpace(request.Severity) ? "info" : request.Severity.Trim().ToLowerInvariant(),
            Category = string.IsNullOrWhiteSpace(request.Category) ? "System" : request.Category.Trim()
        };

        db.InAppNotifications.Add(item);
        await db.SaveChangesAsync(ct);

        return Result.Success(new InAppNotificationDto(
            item.Id, item.TenantId, item.TargetUserId, item.Title, item.Message,
            item.Severity, item.Category, item.IsRead, item.ReadAtUtc, item.CreatedAtUtc));
    }

    public async Task<Result<InAppNotificationDto>> CreateInternalAsync(CreateInAppNotificationRequest request, CancellationToken ct = default)
    {
        var item = new InAppNotification
        {
            TenantId = request.TenantId,
            TargetUserId = request.TargetUserId,
            Title = request.Title.Trim(),
            Message = request.Message.Trim(),
            Severity = string.IsNullOrWhiteSpace(request.Severity) ? "info" : request.Severity.Trim().ToLowerInvariant(),
            Category = string.IsNullOrWhiteSpace(request.Category) ? "System" : request.Category.Trim()
        };

        db.InAppNotifications.Add(item);
        await db.SaveChangesAsync(ct);

        return Result.Success(new InAppNotificationDto(
            item.Id, item.TenantId, item.TargetUserId, item.Title, item.Message,
            item.Severity, item.Category, item.IsRead, item.ReadAtUtc, item.CreatedAtUtc));
    }

    public async Task<Result> MarkAsReadAsync(Guid id, CancellationToken ct = default)
    {
        if (!tenantContext.IsAuthenticated || (!tenantContext.IsSuperAdmin && !tenantContext.HasTenant))
            return Result.Failure(Error.Forbidden("notifications.scope_required", "Valid platform or tenant scope is required."));

        var item = await db.InAppNotifications.FirstOrDefaultAsync(n => n.Id == id, ct);
        if (item is null)
            return Result.Failure(Error.NotFound("notifications.not_found", "Notification not found."));

        item.IsRead = true;
        item.ReadAtUtc = DateTime.UtcNow;
        await db.SaveChangesAsync(ct);
        return Result.Success();
    }

    public async Task<Result> MarkAllAsReadAsync(CancellationToken ct = default)
    {
        if (!tenantContext.IsAuthenticated || (!tenantContext.IsSuperAdmin && !tenantContext.HasTenant))
            return Result.Failure(Error.Forbidden("notifications.scope_required", "Valid platform or tenant scope is required."));

        var unread = await db.InAppNotifications.Where(n => !n.IsRead).ToListAsync(ct);
        var now = DateTime.UtcNow;
        foreach (var n in unread)
        {
            n.IsRead = true;
            n.ReadAtUtc = now;
        }
        await db.SaveChangesAsync(ct);
        return Result.Success();
    }
}

public static class DependencyInjection
{
    public static IServiceCollection AddNotificationManagementInfrastructure(
        this IServiceCollection services,
        IConfiguration configuration)
    {
        var connectionString = configuration.GetConnectionString("NotificationManagementDb")
            ?? configuration.GetConnectionString("DefaultConnection")
            ?? "Host=localhost;Port=5432;Database=eclinic_erp;Username=postgres;Password=postgres";

        services.AddDbContext<NotificationManagementDbContext>(options =>
            options.UseNpgsql(connectionString, npgsql =>
                npgsql.MigrationsHistoryTable("__EFMigrationsHistory", NotificationManagementDbContext.SchemaName)));

        services.AddScoped<INotificationService, NotificationService>();
        services.AddNotificationManagementApplication();
        return services;
    }
}
