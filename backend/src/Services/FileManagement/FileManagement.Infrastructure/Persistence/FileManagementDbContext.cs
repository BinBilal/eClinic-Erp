using eClinic.FileManagement.Domain.Entities;
using eClinic.SharedKernel.Tenancy;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Design;

namespace eClinic.FileManagement.Infrastructure.Persistence;

public sealed class FileManagementDbContext : DbContext
{
    public const string SchemaName = "file_management";
    private readonly ITenantContext? _tenantContext;

    public FileManagementDbContext(
        DbContextOptions<FileManagementDbContext> options,
        ITenantContext? tenantContext = null) : base(options)
    {
        _tenantContext = tenantContext;
    }

    private bool IsSuperAdminScope => _tenantContext is { IsSuperAdmin: true };
    private bool IsTenantScope => _tenantContext is { IsSuperAdmin: false } ctx && ctx.TenantId.HasValue;
    private Guid EffectiveTenantId => _tenantContext?.TenantId ?? Guid.Empty;

    public DbSet<StoredFileMetadata> StoredFiles => Set<StoredFileMetadata>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        modelBuilder.HasDefaultSchema(SchemaName);

        modelBuilder.Entity<StoredFileMetadata>(b =>
        {
            b.ToTable("stored_files");
            b.HasKey(x => x.Id);
            b.Property(x => x.Scope).HasMaxLength(40).IsRequired();
            b.Property(x => x.OriginalFileName).HasMaxLength(220).IsRequired();
            b.Property(x => x.Category).HasMaxLength(60).IsRequired();
            b.Property(x => x.ContentType).HasMaxLength(120).IsRequired();
            b.Property(x => x.Sha256Checksum).HasMaxLength(64).IsRequired();
            b.Property(x => x.StorageKey).HasMaxLength(260).IsRequired();
            b.Property(x => x.UploadedByEmail).HasMaxLength(180).IsRequired();
            b.HasIndex(x => x.StorageKey).IsUnique();
            b.HasIndex(x => new { x.TenantId, x.Category, x.CreatedAtUtc });

            // Fail-closed dual scope:
            // SuperAdmin sees ONLY TenantId == null; Tenants see ONLY their TenantId; null context sees 0 rows.
            b.HasQueryFilter(e =>
                !e.IsDeleted &&
                ((IsSuperAdminScope && e.TenantId == null) ||
                 (IsTenantScope && e.TenantId == EffectiveTenantId)));
        });
    }

    public override Task<int> SaveChangesAsync(CancellationToken cancellationToken = default)
    {
        if (_tenantContext is null)
            throw new UnauthorizedAccessException("FileManagementDbContext requires an authenticated tenant or platform context.");

        if (!_tenantContext.IsSuperAdmin)
        {
            var tenantId = _tenantContext.EnsureTenantId();
            foreach (var entry in ChangeTracker.Entries<StoredFileMetadata>()
                .Where(e => e.State is EntityState.Added or EntityState.Modified))
            {
                entry.Entity.TenantId = tenantId;
            }
        }
        else
        {
            foreach (var entry in ChangeTracker.Entries<StoredFileMetadata>()
                .Where(e => e.State is EntityState.Added or EntityState.Modified))
            {
                entry.Entity.TenantId = null;
            }
        }

        return base.SaveChangesAsync(cancellationToken);
    }
}

public sealed class FileManagementDbContextFactory : IDesignTimeDbContextFactory<FileManagementDbContext>
{
    public FileManagementDbContext CreateDbContext(string[] args)
    {
        var connStr = Environment.GetEnvironmentVariable("ECLINIC_DEFAULT_DB")
            ?? "Host=localhost;Port=5432;Database=eclinic_erp;Username=postgres;Password=postgres";

        var builder = new DbContextOptionsBuilder<FileManagementDbContext>();
        builder.UseNpgsql(connStr, npgsql =>
            npgsql.MigrationsHistoryTable("__EFMigrationsHistory", FileManagementDbContext.SchemaName));
        return new FileManagementDbContext(builder.Options);
    }
}
