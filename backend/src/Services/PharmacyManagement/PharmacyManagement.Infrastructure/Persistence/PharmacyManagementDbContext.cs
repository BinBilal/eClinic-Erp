using eClinic.PharmacyManagement.Domain.Entities;
using eClinic.SharedKernel.Primitives;
using eClinic.SharedKernel.Tenancy;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Design;

namespace eClinic.PharmacyManagement.Infrastructure.Persistence;

public sealed class PharmacyManagementDbContext : DbContext
{
    public const string SchemaName = "pharmacy";
    private readonly ITenantContext? _tenantContext;

    public PharmacyManagementDbContext(
        DbContextOptions<PharmacyManagementDbContext> options,
        ITenantContext? tenantContext = null) : base(options)
    {
        _tenantContext = tenantContext;
    }

    public DbSet<PharmacyProfile> PharmacyProfiles => Set<PharmacyProfile>();
    public DbSet<PharmacyBranch> PharmacyBranches => Set<PharmacyBranch>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        modelBuilder.HasDefaultSchema(SchemaName);

        modelBuilder.Entity<PharmacyProfile>(b =>
        {
            b.ToTable("pharmacy_profiles");
            b.HasKey(x => x.Id);
            b.Property(x => x.PharmacyName).HasMaxLength(180).IsRequired();
            b.Property(x => x.LicenseNumber).HasMaxLength(80).IsRequired();
            b.Property(x => x.PharmacistInCharge).HasMaxLength(140).IsRequired();
            b.HasIndex(x => x.TenantId).IsUnique();
            b.HasQueryFilter(e =>
                !e.IsDeleted &&
                _tenantContext != null &&
                !_tenantContext.IsSuperAdmin &&
                _tenantContext.TenantId.HasValue &&
                e.TenantId == _tenantContext.TenantId.Value);
        });

        modelBuilder.Entity<PharmacyBranch>(b =>
        {
            b.ToTable("pharmacy_branches");
            b.HasKey(x => x.Id);
            b.Property(x => x.BranchCode).HasMaxLength(32).IsRequired();
            b.Property(x => x.BranchName).HasMaxLength(150).IsRequired();
            b.HasIndex(x => new { x.TenantId, x.BranchCode }).IsUnique();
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
                throw new UnauthorizedAccessException("Cannot persist Pharmacy entities without an authoritative tenant context.");

            foreach (var entry in addedOwned)
            {
                entry.Entity.TenantId = _tenantContext.TenantId.Value;
            }
        }
        return base.SaveChangesAsync(cancellationToken);
    }
}

public sealed class PharmacyManagementDbContextFactory : IDesignTimeDbContextFactory<PharmacyManagementDbContext>
{
    public PharmacyManagementDbContext CreateDbContext(string[] args)
    {
        var connStr = Environment.GetEnvironmentVariable("ECLINIC_DEFAULT_DB")
            ?? "Host=localhost;Port=5432;Database=eclinic_erp;Username=postgres;Password=postgres";

        var builder = new DbContextOptionsBuilder<PharmacyManagementDbContext>();
        builder.UseNpgsql(connStr, npgsql =>
            npgsql.MigrationsHistoryTable("__EFMigrationsHistory", PharmacyManagementDbContext.SchemaName));
        return new PharmacyManagementDbContext(builder.Options);
    }
}
