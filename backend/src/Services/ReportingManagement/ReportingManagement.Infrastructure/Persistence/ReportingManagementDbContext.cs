using eClinic.ReportingManagement.Domain.Entities;
using eClinic.SharedKernel.Tenancy;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Design;

namespace eClinic.ReportingManagement.Infrastructure.Persistence;

public sealed class ReportingManagementDbContext : DbContext
{
    public const string SchemaName = "reporting";
    private readonly ITenantContext? _tenantContext;

    public ReportingManagementDbContext(
        DbContextOptions<ReportingManagementDbContext> options,
        ITenantContext? tenantContext = null) : base(options)
    {
        _tenantContext = tenantContext;
    }

    private bool IsSuperAdminScope => _tenantContext is { IsSuperAdmin: true };
    private bool IsTenantScope => _tenantContext is { IsSuperAdmin: false } ctx && ctx.TenantId.HasValue;
    private Guid EffectiveTenantId => _tenantContext?.TenantId ?? Guid.Empty;

    public DbSet<ReportExecutionLog> ReportExecutionLogs => Set<ReportExecutionLog>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        modelBuilder.HasDefaultSchema(SchemaName);

        modelBuilder.Entity<ReportExecutionLog>(b =>
        {
            b.ToTable("report_execution_logs");
            b.HasKey(x => x.Id);
            b.Property(x => x.Scope).HasMaxLength(40).IsRequired();
            b.Property(x => x.ReportCode).HasMaxLength(80).IsRequired();
            b.Property(x => x.ReportTitle).HasMaxLength(160).IsRequired();
            b.Property(x => x.PeriodFilter).HasMaxLength(20).IsRequired();
            b.Property(x => x.RequestedByEmail).HasMaxLength(180).IsRequired();
            b.HasIndex(x => new { x.TenantId, x.ExecutedAtUtc });

            // Fail-closed dual scope:
            // SuperAdmin sees ONLY TenantId == null; Tenants see ONLY their own TenantId; null context sees 0 rows.
            b.HasQueryFilter(e =>
                !e.IsDeleted &&
                ((IsSuperAdminScope && e.TenantId == null) ||
                 (IsTenantScope && e.TenantId == EffectiveTenantId)));
        });
    }

    public override Task<int> SaveChangesAsync(CancellationToken cancellationToken = default)
    {
        if (_tenantContext is null)
            throw new UnauthorizedAccessException("ReportingManagementDbContext requires an authenticated tenant or platform context.");

        if (!_tenantContext.IsSuperAdmin)
        {
            var tenantId = _tenantContext.EnsureTenantId();
            foreach (var entry in ChangeTracker.Entries<ReportExecutionLog>()
                .Where(e => e.State is EntityState.Added or EntityState.Modified))
            {
                entry.Entity.TenantId = tenantId;
            }
        }
        else
        {
            foreach (var entry in ChangeTracker.Entries<ReportExecutionLog>()
                .Where(e => e.State is EntityState.Added or EntityState.Modified))
            {
                entry.Entity.TenantId = null;
            }
        }

        return base.SaveChangesAsync(cancellationToken);
    }
}

public sealed class ReportingManagementDbContextFactory : IDesignTimeDbContextFactory<ReportingManagementDbContext>
{
    public ReportingManagementDbContext CreateDbContext(string[] args)
    {
        var connStr = Environment.GetEnvironmentVariable("ECLINIC_DEFAULT_DB")
            ?? "Host=localhost;Port=5432;Database=eclinic_erp;Username=postgres;Password=postgres";

        var builder = new DbContextOptionsBuilder<ReportingManagementDbContext>();
        builder.UseNpgsql(connStr, npgsql =>
            npgsql.MigrationsHistoryTable("__EFMigrationsHistory", ReportingManagementDbContext.SchemaName));
        return new ReportingManagementDbContext(builder.Options);
    }
}
