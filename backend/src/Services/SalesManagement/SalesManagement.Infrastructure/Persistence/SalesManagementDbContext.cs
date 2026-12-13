using eClinic.SalesManagement.Domain.Entities;
using eClinic.SharedKernel.Primitives;
using eClinic.SharedKernel.Tenancy;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Design;

namespace eClinic.SalesManagement.Infrastructure.Persistence;

public sealed class SalesManagementDbContext : DbContext
{
    public const string SchemaName = "sales";
    private readonly ITenantContext? _tenantContext;

    public SalesManagementDbContext(
        DbContextOptions<SalesManagementDbContext> options,
        ITenantContext? tenantContext = null) : base(options)
    {
        _tenantContext = tenantContext;
    }

    private bool HasAuthorizedTenantScope =>
        _tenantContext is { IsSuperAdmin: false } ctx && ctx.TenantId.HasValue;

    private Guid EffectiveTenantId =>
        _tenantContext?.TenantId ?? Guid.Empty;

    public DbSet<SaleInvoice> SaleInvoices => Set<SaleInvoice>();
    public DbSet<SaleLineItem> SaleLineItems => Set<SaleLineItem>();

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

        modelBuilder.Entity<SaleInvoice>(b =>
        {
            b.ToTable("sale_invoices");
            b.HasKey(x => x.Id);
            b.Property(x => x.InvoiceNumber).HasMaxLength(50).IsRequired();
            b.Property(x => x.ReceiptNumber).HasMaxLength(50).IsRequired();
            b.Property(x => x.CustomerName).HasMaxLength(180).IsRequired();
            b.Property(x => x.PaymentMethod).HasMaxLength(40).IsRequired();
            b.Ignore(x => x.BalanceDue);
            b.HasIndex(x => new { x.TenantId, x.InvoiceNumber }).IsUnique();
            b.HasIndex(x => new { x.TenantId, x.SaleDateUtc });
            b.HasQueryFilter(e => !e.IsDeleted && HasAuthorizedTenantScope && e.TenantId == EffectiveTenantId);
        });

        modelBuilder.Entity<SaleLineItem>(b =>
        {
            b.ToTable("sale_line_items");
            b.HasKey(x => x.Id);
            b.Property(x => x.ProductName).HasMaxLength(200).IsRequired();
            b.HasOne(x => x.SaleInvoice)
                .WithMany(i => i.Items)
                .HasForeignKey(x => x.SaleInvoiceId)
                .OnDelete(DeleteBehavior.Cascade);
        });
    }

    public override Task<int> SaveChangesAsync(CancellationToken cancellationToken = default)
    {
        var addedOwned = ChangeTracker.Entries<ITenantOwned>().Where(e => e.State == EntityState.Added).ToList();
        if (addedOwned.Count > 0)
        {
            if (_tenantContext is null || _tenantContext.IsSuperAdmin || !_tenantContext.TenantId.HasValue)
                throw new UnauthorizedAccessException("Cannot persist Sales entities without an authoritative tenant context.");

            foreach (var entry in addedOwned)
            {
                entry.Entity.TenantId = _tenantContext.TenantId.Value;
            }
        }
        return base.SaveChangesAsync(cancellationToken);
    }
}

public sealed class SalesManagementDbContextFactory : IDesignTimeDbContextFactory<SalesManagementDbContext>
{
    public SalesManagementDbContext CreateDbContext(string[] args)
    {
        var connStr = Environment.GetEnvironmentVariable("ECLINIC_DEFAULT_DB")
            ?? "Host=localhost;Port=5432;Database=eclinic_erp;Username=postgres;Password=postgres";

        var builder = new DbContextOptionsBuilder<SalesManagementDbContext>();
        builder.UseNpgsql(connStr, npgsql =>
            npgsql.MigrationsHistoryTable("__EFMigrationsHistory", SalesManagementDbContext.SchemaName));
        return new SalesManagementDbContext(builder.Options);
    }
}
