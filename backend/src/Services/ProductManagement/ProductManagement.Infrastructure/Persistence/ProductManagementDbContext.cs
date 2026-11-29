using eClinic.ProductManagement.Domain.Entities;
using eClinic.SharedKernel.Primitives;
using eClinic.SharedKernel.Tenancy;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Design;

namespace eClinic.ProductManagement.Infrastructure.Persistence;

public sealed class ProductManagementDbContext : DbContext
{
    public const string SchemaName = "product";
    private readonly ITenantContext? _tenantContext;

    public ProductManagementDbContext(
        DbContextOptions<ProductManagementDbContext> options,
        ITenantContext? tenantContext = null) : base(options)
    {
        _tenantContext = tenantContext;
    }

    public DbSet<ProductCategory> ProductCategories => Set<ProductCategory>();
    public DbSet<Product> Products => Set<Product>();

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

        modelBuilder.Entity<ProductCategory>(b =>
        {
            b.ToTable("product_categories");
            b.HasKey(x => x.Id);
            b.Property(x => x.Name).HasMaxLength(100).IsRequired();
            b.HasIndex(x => new { x.TenantId, x.Name }).IsUnique();
            b.HasQueryFilter(e =>
                !e.IsDeleted &&
                _tenantContext != null &&
                !_tenantContext.IsSuperAdmin &&
                _tenantContext.TenantId.HasValue &&
                e.TenantId == _tenantContext.TenantId.Value);
        });

        modelBuilder.Entity<Product>(b =>
        {
            b.ToTable("products");
            b.HasKey(x => x.Id);
            b.Property(x => x.Sku).HasMaxLength(64).IsRequired();
            b.Property(x => x.Name).HasMaxLength(200).IsRequired();
            b.Property(x => x.GenericName).HasMaxLength(200);
            b.Property(x => x.Category).HasMaxLength(100).IsRequired();
            b.Property(x => x.Unit).HasMaxLength(40).IsRequired();
            b.HasIndex(x => new { x.TenantId, x.Sku }).IsUnique();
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
                throw new UnauthorizedAccessException("Cannot persist Product entities without an authoritative tenant context.");

            foreach (var entry in addedOwned)
            {
                entry.Entity.TenantId = _tenantContext.TenantId.Value;
            }
        }
        return base.SaveChangesAsync(cancellationToken);
    }
}

public sealed class ProductManagementDbContextFactory : IDesignTimeDbContextFactory<ProductManagementDbContext>
{
    public ProductManagementDbContext CreateDbContext(string[] args)
    {
        var connStr = Environment.GetEnvironmentVariable("ECLINIC_DEFAULT_DB")
            ?? "Host=localhost;Port=5432;Database=eclinic_erp;Username=postgres;Password=postgres";

        var builder = new DbContextOptionsBuilder<ProductManagementDbContext>();
        builder.UseNpgsql(connStr, npgsql =>
            npgsql.MigrationsHistoryTable("__EFMigrationsHistory", ProductManagementDbContext.SchemaName));
        return new ProductManagementDbContext(builder.Options);
    }
}
