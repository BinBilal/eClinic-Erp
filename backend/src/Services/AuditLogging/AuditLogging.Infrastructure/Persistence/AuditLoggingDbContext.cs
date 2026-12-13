using eClinic.AuditLogging.Domain.Entities;
using eClinic.SharedKernel.Tenancy;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Design;

namespace eClinic.AuditLogging.Infrastructure.Persistence;

public sealed class AuditLoggingDbContext : DbContext
{
    public const string SchemaName = "audit";
    private readonly ITenantContext? _tenantContext;

    public AuditLoggingDbContext(
        DbContextOptions<AuditLoggingDbContext> options,
        ITenantContext? tenantContext = null) : base(options)
    {
        _tenantContext = tenantContext;
    }

    private bool IsSuperAdminScope => _tenantContext is { IsSuperAdmin: true };
    private bool IsTenantScope => _tenantContext is { IsSuperAdmin: false } ctx && ctx.TenantId.HasValue;
    private Guid EffectiveTenantId => _tenantContext?.TenantId ?? Guid.Empty;

    public DbSet<AuditTrailEntry> AuditTrailEntries => Set<AuditTrailEntry>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        modelBuilder.HasDefaultSchema(SchemaName);

        modelBuilder.Entity<AuditTrailEntry>(b =>
        {
            b.ToTable("audit_trail_entries");
            b.HasKey(x => x.Id);
            b.Property(x => x.Scope).HasMaxLength(40).IsRequired();
            b.Property(x => x.ActorEmail).HasMaxLength(180).IsRequired();
            b.Property(x => x.ActorRole).HasMaxLength(80).IsRequired();
            b.Property(x => x.Module).HasMaxLength(80).IsRequired();
            b.Property(x => x.Action).HasMaxLength(80).IsRequired();
            b.Property(x => x.Resource).HasMaxLength(80).IsRequired();
            b.Property(x => x.ResourceId).HasMaxLength(120).IsRequired();
            b.Property(x => x.Description).HasMaxLength(800).IsRequired();
            b.HasIndex(x => new { x.TenantId, x.TimestampUtc });
            b.HasIndex(x => new { x.Module, x.Action });

            // Fail-closed dual scope:
            // SuperAdmin reads ONLY platform events (TenantId == null); Tenants read ONLY their own TenantId; null context sees 0 rows.
            b.HasQueryFilter(e =>
                !e.IsDeleted &&
                ((IsSuperAdminScope && e.TenantId == null) ||
                 (IsTenantScope && e.TenantId == EffectiveTenantId)));
        });
    }
}

public sealed class AuditLoggingDbContextFactory : IDesignTimeDbContextFactory<AuditLoggingDbContext>
{
    public AuditLoggingDbContext CreateDbContext(string[] args)
    {
        var connStr = Environment.GetEnvironmentVariable("ECLINIC_DEFAULT_DB")
            ?? "Host=localhost;Port=5432;Database=eclinic_erp;Username=postgres;Password=postgres";

        var builder = new DbContextOptionsBuilder<AuditLoggingDbContext>();
        builder.UseNpgsql(connStr, npgsql =>
            npgsql.MigrationsHistoryTable("__EFMigrationsHistory", AuditLoggingDbContext.SchemaName));
        return new AuditLoggingDbContext(builder.Options);
    }
}
