using eClinic.PharmaceuticalManagement.Domain.Entities;
using eClinic.SharedKernel.Primitives;
using eClinic.SharedKernel.Tenancy;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Design;

namespace eClinic.PharmaceuticalManagement.Infrastructure.Persistence;

public sealed class PharmaceuticalManagementDbContext : DbContext
{
    public const string SchemaName = "pharmaceutical";
    private readonly ITenantContext? _tenantContext;

    public PharmaceuticalManagementDbContext(
        DbContextOptions<PharmaceuticalManagementDbContext> options,
        ITenantContext? tenantContext = null) : base(options)
    {
        _tenantContext = tenantContext;
    }

    public DbSet<PharmaceuticalProfile> PharmaceuticalProfiles => Set<PharmaceuticalProfile>();
    public DbSet<WarehouseZone> WarehouseZones => Set<WarehouseZone>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        modelBuilder.HasDefaultSchema(SchemaName);
        foreach (var property in modelBuilder.Model.GetEntityTypes()
            .SelectMany(t => t.GetProperties())
            .Where(p => p.ClrType == typeof(decimal) || p.ClrType == typeof(decimal?)))
        {
            property.SetPrecision(18);
            property.SetScale(2);
        }

        modelBuilder.Entity<PharmaceuticalProfile>(b =>
        {
            b.ToTable("pharmaceutical_profiles");
            b.HasKey(x => x.Id);
            b.Property(x => x.CompanyName).HasMaxLength(180).IsRequired();
            b.Property(x => x.WholesaleLicenseNumber).HasMaxLength(80).IsRequired();
            b.HasIndex(x => x.TenantId).IsUnique();
            b.HasQueryFilter(e =>
                !e.IsDeleted &&
                _tenantContext != null &&
                !_tenantContext.IsSuperAdmin &&
                _tenantContext.TenantId.HasValue &&
                e.TenantId == _tenantContext.TenantId.Value);
        });

        modelBuilder.Entity<WarehouseZone>(b =>
        {
            b.ToTable("warehouse_zones");
            b.HasKey(x => x.Id);
            b.Property(x => x.ZoneCode).HasMaxLength(32).IsRequired();
            b.Property(x => x.ZoneName).HasMaxLength(150).IsRequired();
            b.HasIndex(x => new { x.TenantId, x.ZoneCode }).IsUnique();
            b.HasQueryFilter(e =>
                !e.IsDeleted &&
                _tenantContext != null &&
                !_tenantContext.IsSuperAdmin &&
                _tenantContext.TenantId.HasValue &&
                e.TenantId == _tenantContext.TenantId.Value);
        });
    }

    public override Task<int> SaveChangesAsync(CancellationToken cancellationToken = default)
    {
        var addedOwned = ChangeTracker.Entries<ITenantOwned>().Where(e => e.State == EntityState.Added).ToList();
        if (addedOwned.Count > 0)
        {
            if (_tenantContext is null || _tenantContext.IsSuperAdmin || !_tenantContext.TenantId.HasValue)
                throw new UnauthorizedAccessException("Cannot persist Pharmaceutical entities without an authoritative tenant context.");

            foreach (var entry in addedOwned)
            {
                entry.Entity.TenantId = _tenantContext.TenantId.Value;
            }
        }
        return base.SaveChangesAsync(cancellationToken);
    }
}

public sealed class PharmaceuticalManagementDbContextFactory : IDesignTimeDbContextFactory<PharmaceuticalManagementDbContext>
{
    public PharmaceuticalManagementDbContext CreateDbContext(string[] args)
    {
        var connStr = Environment.GetEnvironmentVariable("ECLINIC_DEFAULT_DB")
            ?? "Host=localhost;Port=5432;Database=eclinic_erp;Username=postgres;Password=postgres";

        var builder = new DbContextOptionsBuilder<PharmaceuticalManagementDbContext>();
        builder.UseNpgsql(connStr, npgsql =>
            npgsql.MigrationsHistoryTable("__EFMigrationsHistory", PharmaceuticalManagementDbContext.SchemaName));
        return new PharmaceuticalManagementDbContext(builder.Options);
    }
}
