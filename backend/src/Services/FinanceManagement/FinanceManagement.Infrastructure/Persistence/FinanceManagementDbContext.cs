using eClinic.FinanceManagement.Domain.Entities;
using eClinic.SharedKernel.Primitives;
using eClinic.SharedKernel.Tenancy;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Design;

namespace eClinic.FinanceManagement.Infrastructure.Persistence;

public sealed class FinanceManagementDbContext : DbContext
{
    public const string SchemaName = "finance";
    private readonly ITenantContext? _tenantContext;

    public FinanceManagementDbContext(
        DbContextOptions<FinanceManagementDbContext> options,
        ITenantContext? tenantContext = null) : base(options)
    {
        _tenantContext = tenantContext;
    }

    public DbSet<ExpenseRecord> ExpenseRecords => Set<ExpenseRecord>();
    public DbSet<FinancialLedgerEntry> FinancialLedgerEntries => Set<FinancialLedgerEntry>();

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

        modelBuilder.Entity<ExpenseRecord>(b =>
        {
            b.ToTable("expense_records");
            b.HasKey(x => x.Id);
            b.Property(x => x.Category).HasMaxLength(80).IsRequired();
            b.Property(x => x.Description).HasMaxLength(240).IsRequired();
            b.Property(x => x.ReferenceNumber).HasMaxLength(60).IsRequired();
            b.HasIndex(x => new { x.TenantId, x.ExpenseDate });
            b.HasQueryFilter(e =>
                !e.IsDeleted &&
                _tenantContext != null &&
                !_tenantContext.IsSuperAdmin &&
                _tenantContext.TenantId.HasValue &&
                e.TenantId == _tenantContext.TenantId.Value);
        });

        modelBuilder.Entity<FinancialLedgerEntry>(b =>
        {
            b.ToTable("financial_ledger_entries");
            b.HasKey(x => x.Id);
            b.Property(x => x.Counterparty).HasMaxLength(180);
            b.Property(x => x.ReferenceNumber).HasMaxLength(80).IsRequired();
            b.HasIndex(x => new { x.TenantId, x.OccurredAtUtc });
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
                throw new UnauthorizedAccessException("Cannot persist Finance entities without an authoritative tenant context.");

            foreach (var entry in addedOwned)
            {
                entry.Entity.TenantId = _tenantContext.TenantId.Value;
            }
        }
        return base.SaveChangesAsync(cancellationToken);
    }
}

public sealed class FinanceManagementDbContextFactory : IDesignTimeDbContextFactory<FinanceManagementDbContext>
{
    public FinanceManagementDbContext CreateDbContext(string[] args)
    {
        var connStr = Environment.GetEnvironmentVariable("ECLINIC_DEFAULT_DB")
            ?? "Host=localhost;Port=5432;Database=eclinic_erp;Username=postgres;Password=postgres";

        var builder = new DbContextOptionsBuilder<FinanceManagementDbContext>();
        builder.UseNpgsql(connStr, npgsql =>
            npgsql.MigrationsHistoryTable("__EFMigrationsHistory", FinanceManagementDbContext.SchemaName));
        return new FinanceManagementDbContext(builder.Options);
    }
}
