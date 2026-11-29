using eClinic.InventoryManagement.Domain.Entities;
using eClinic.SharedKernel.Primitives;
using eClinic.SharedKernel.Tenancy;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Design;

namespace eClinic.InventoryManagement.Infrastructure.Persistence;

public sealed class InventoryManagementDbContext : DbContext
{
    public const string SchemaName = "inventory";
    private readonly ITenantContext? _tenantContext;

    public InventoryManagementDbContext(
        DbContextOptions<InventoryManagementDbContext> options,
        ITenantContext? tenantContext = null) : base(options)
    {
        _tenantContext = tenantContext;
    }

    public DbSet<InventoryBatch> InventoryBatches => Set<InventoryBatch>();
    public DbSet<StockMovement> StockMovements => Set<StockMovement>();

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

        modelBuilder.Entity<InventoryBatch>(b =>
        {
            b.ToTable("inventory_batches");
            b.HasKey(x => x.Id);
            b.Property(x => x.ProductName).HasMaxLength(200).IsRequired();
            b.Property(x => x.BatchNumber).HasMaxLength(64).IsRequired();
            b.Property(x => x.WarehouseLocation).HasMaxLength(100);
            b.HasIndex(x => new { x.TenantId, x.ProductId, x.BatchNumber }).IsUnique();
            b.HasIndex(x => new { x.TenantId, x.ExpiryDate });
            b.HasQueryFilter(e =>
                !e.IsDeleted &&
                _tenantContext != null &&
                !_tenantContext.IsSuperAdmin &&
                _tenantContext.TenantId.HasValue &&
                e.TenantId == _tenantContext.TenantId.Value);
        });

        modelBuilder.Entity<StockMovement>(b =>
        {
            b.ToTable("stock_movements");
            b.HasKey(x => x.Id);
            b.Property(x => x.ProductName).HasMaxLength(200).IsRequired();
            b.Property(x => x.BatchNumber).HasMaxLength(64);
            b.Property(x => x.ReferenceNumber).HasMaxLength(80);
            b.Property(x => x.Note).HasMaxLength(300);
            b.HasIndex(x => new { x.TenantId, x.ProductId, x.OccurredAtUtc });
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
                throw new UnauthorizedAccessException("Cannot persist Inventory entities without an authoritative tenant context.");

            foreach (var entry in addedOwned)
            {
                entry.Entity.TenantId = _tenantContext.TenantId.Value;
            }
        }
        return base.SaveChangesAsync(cancellationToken);
    }
}

public sealed class InventoryManagementDbContextFactory : IDesignTimeDbContextFactory<InventoryManagementDbContext>
{
    public InventoryManagementDbContext CreateDbContext(string[] args)
    {
        var connStr = Environment.GetEnvironmentVariable("ECLINIC_DEFAULT_DB")
            ?? "Host=localhost;Port=5432;Database=eclinic_erp;Username=postgres;Password=postgres";

        var builder = new DbContextOptionsBuilder<InventoryManagementDbContext>();
        builder.UseNpgsql(connStr, npgsql =>
            npgsql.MigrationsHistoryTable("__EFMigrationsHistory", InventoryManagementDbContext.SchemaName));
        return new InventoryManagementDbContext(builder.Options);
    }
}
