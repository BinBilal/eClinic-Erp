using eClinic.CustomerManagement.Domain.Entities;
using eClinic.SharedKernel.Primitives;
using eClinic.SharedKernel.Tenancy;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Design;

namespace eClinic.CustomerManagement.Infrastructure.Persistence;

public sealed class CustomerManagementDbContext : DbContext
{
    public const string SchemaName = "customer";
    private readonly ITenantContext? _tenantContext;

    public CustomerManagementDbContext(
        DbContextOptions<CustomerManagementDbContext> options,
        ITenantContext? tenantContext = null) : base(options)
    {
        _tenantContext = tenantContext;
    }

    public DbSet<Customer> Customers => Set<Customer>();
    public DbSet<CustomerBalanceTransaction> CustomerBalanceTransactions => Set<CustomerBalanceTransaction>();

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

        modelBuilder.Entity<Customer>(b =>
        {
            b.ToTable("customers");
            b.HasKey(x => x.Id);
            b.Property(x => x.FullName).HasMaxLength(180).IsRequired();
            b.Property(x => x.CustomerType).HasMaxLength(60).IsRequired();
            b.Property(x => x.Phone).HasMaxLength(40).IsRequired();
            b.HasIndex(x => new { x.TenantId, x.FullName });
            b.HasQueryFilter(e =>
                !e.IsDeleted &&
                _tenantContext != null &&
                !_tenantContext.IsSuperAdmin &&
                _tenantContext.TenantId.HasValue &&
                e.TenantId == _tenantContext.TenantId.Value);
        });

        modelBuilder.Entity<CustomerBalanceTransaction>(b =>
        {
            b.ToTable("customer_balance_transactions");
            b.HasKey(x => x.Id);
            b.HasOne(x => x.Customer)
                .WithMany(c => c.Transactions)
                .HasForeignKey(x => x.CustomerId)
                .OnDelete(DeleteBehavior.Cascade);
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
                throw new UnauthorizedAccessException("Cannot persist Customer entities without an authoritative tenant context.");

            foreach (var entry in addedOwned)
            {
                entry.Entity.TenantId = _tenantContext.TenantId.Value;
            }
        }
        return base.SaveChangesAsync(cancellationToken);
    }
}

public sealed class CustomerManagementDbContextFactory : IDesignTimeDbContextFactory<CustomerManagementDbContext>
{
    public CustomerManagementDbContext CreateDbContext(string[] args)
    {
        var connStr = Environment.GetEnvironmentVariable("ECLINIC_DEFAULT_DB")
            ?? "Host=localhost;Port=5432;Database=eclinic_erp;Username=postgres;Password=postgres";

        var builder = new DbContextOptionsBuilder<CustomerManagementDbContext>();
        builder.UseNpgsql(connStr, npgsql =>
            npgsql.MigrationsHistoryTable("__EFMigrationsHistory", CustomerManagementDbContext.SchemaName));
        return new CustomerManagementDbContext(builder.Options);
    }
}
