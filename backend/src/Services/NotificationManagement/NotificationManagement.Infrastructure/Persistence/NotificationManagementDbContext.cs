using eClinic.NotificationManagement.Domain.Entities;
using eClinic.SharedKernel.Tenancy;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Design;

namespace eClinic.NotificationManagement.Infrastructure.Persistence;

public sealed class NotificationManagementDbContext : DbContext
{
    public const string SchemaName = "notification";
    private readonly ITenantContext? _tenantContext;

    public NotificationManagementDbContext(
        DbContextOptions<NotificationManagementDbContext> options,
        ITenantContext? tenantContext = null) : base(options)
    {
        _tenantContext = tenantContext;
    }

    private bool IsSuperAdminScope => _tenantContext is { IsSuperAdmin: true };
    private bool IsTenantScope => _tenantContext is { IsSuperAdmin: false } ctx && ctx.TenantId.HasValue;
    private Guid EffectiveTenantId => _tenantContext?.TenantId ?? Guid.Empty;

    public DbSet<InAppNotification> InAppNotifications => Set<InAppNotification>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        modelBuilder.HasDefaultSchema(SchemaName);

        modelBuilder.Entity<InAppNotification>(b =>
        {
            b.ToTable("in_app_notifications");
            b.HasKey(x => x.Id);
            b.Property(x => x.Title).HasMaxLength(160).IsRequired();
            b.Property(x => x.Message).HasMaxLength(600).IsRequired();
            b.Property(x => x.Severity).HasMaxLength(30).IsRequired();
            b.Property(x => x.Category).HasMaxLength(60).IsRequired();
            b.HasIndex(x => new { x.TenantId, x.IsRead, x.CreatedAtUtc });
            // Fail-closed dual scope: SuperAdmin sees ONLY TenantId == null; Tenants see ONLY their TenantId; null context sees 0 rows.
            b.HasQueryFilter(e =>
                !e.IsDeleted &&
                ((IsSuperAdminScope && e.TenantId == null) ||
                 (IsTenantScope && e.TenantId == EffectiveTenantId)));
        });
    }
}

public sealed class NotificationManagementDbContextFactory : IDesignTimeDbContextFactory<NotificationManagementDbContext>
{
    public NotificationManagementDbContext CreateDbContext(string[] args)
    {
        var connStr = Environment.GetEnvironmentVariable("ECLINIC_DEFAULT_DB")
            ?? "Host=localhost;Port=5432;Database=eclinic_erp;Username=postgres;Password=postgres";

        var builder = new DbContextOptionsBuilder<NotificationManagementDbContext>();
        builder.UseNpgsql(connStr, npgsql =>
            npgsql.MigrationsHistoryTable("__EFMigrationsHistory", NotificationManagementDbContext.SchemaName));
        return new NotificationManagementDbContext(builder.Options);
    }
}
