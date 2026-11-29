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
                _tenantContext != null &&
                (_tenantContext.IsSuperAdmin
                    ? e.TenantId == null
                    : _tenantContext.TenantId.HasValue && e.TenantId == _tenantContext.TenantId.Value));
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
