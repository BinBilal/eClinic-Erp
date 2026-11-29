using eClinic.LaboratoryManagement.Domain.Entities;
using eClinic.SharedKernel.Primitives;
using eClinic.SharedKernel.Tenancy;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Design;

namespace eClinic.LaboratoryManagement.Infrastructure.Persistence;

public sealed class LaboratoryManagementDbContext : DbContext
{
    public const string SchemaName = "laboratory";
    private readonly ITenantContext? _tenantContext;

    public LaboratoryManagementDbContext(
        DbContextOptions<LaboratoryManagementDbContext> options,
        ITenantContext? tenantContext = null) : base(options)
    {
        _tenantContext = tenantContext;
    }

    public DbSet<LabPatient> LabPatients => Set<LabPatient>();
    public DbSet<LabTestRequest> LabTestRequests => Set<LabTestRequest>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        modelBuilder.HasDefaultSchema(SchemaName);

        modelBuilder.Entity<LabPatient>(b =>
        {
            b.ToTable("lab_patients");
            b.HasKey(x => x.Id);
            b.Property(x => x.PatientCode).HasMaxLength(40).IsRequired();
            b.Property(x => x.FullName).HasMaxLength(180).IsRequired();
            b.Property(x => x.Phone).HasMaxLength(40).IsRequired();
            b.HasIndex(x => new { x.TenantId, x.PatientCode }).IsUnique();
            b.HasQueryFilter(e =>
                !e.IsDeleted &&
                _tenantContext != null &&
                !_tenantContext.IsSuperAdmin &&
                _tenantContext.TenantId.HasValue &&
                e.TenantId == _tenantContext.TenantId.Value);
        });

        modelBuilder.Entity<LabTestRequest>(b =>
        {
            b.ToTable("lab_test_requests");
            b.HasKey(x => x.Id);
            b.Property(x => x.RequestNumber).HasMaxLength(40).IsRequired();
            b.Property(x => x.TestName).HasMaxLength(180).IsRequired();
            b.Property(x => x.TestCategory).HasMaxLength(100).IsRequired();
            b.Property(x => x.ReportFileName).HasMaxLength(220);
            b.Property(x => x.WhatsAppDeliveryStatus).HasMaxLength(120);
            b.HasIndex(x => new { x.TenantId, x.RequestNumber }).IsUnique();
            b.HasOne(x => x.Patient)
                .WithMany(p => p.TestRequests)
                .HasForeignKey(x => x.PatientId)
                .OnDelete(DeleteBehavior.Restrict);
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
                throw new UnauthorizedAccessException("Cannot persist Laboratory entities without an authoritative tenant context.");

            foreach (var entry in addedOwned)
            {
                entry.Entity.TenantId = _tenantContext.TenantId.Value;
            }
        }
        return base.SaveChangesAsync(cancellationToken);
    }
}

public sealed class LaboratoryManagementDbContextFactory : IDesignTimeDbContextFactory<LaboratoryManagementDbContext>
{
    public LaboratoryManagementDbContext CreateDbContext(string[] args)
    {
        var connStr = Environment.GetEnvironmentVariable("ECLINIC_DEFAULT_DB")
            ?? "Host=localhost;Port=5432;Database=eclinic_erp;Username=postgres;Password=postgres";

        var builder = new DbContextOptionsBuilder<LaboratoryManagementDbContext>();
        builder.UseNpgsql(connStr, npgsql =>
            npgsql.MigrationsHistoryTable("__EFMigrationsHistory", LaboratoryManagementDbContext.SchemaName));
        return new LaboratoryManagementDbContext(builder.Options);
    }
}
