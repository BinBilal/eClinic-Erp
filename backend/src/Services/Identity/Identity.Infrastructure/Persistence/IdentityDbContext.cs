using eClinic.Identity.Domain.Entities;
using eClinic.SharedKernel.Tenancy;
using Microsoft.AspNetCore.Identity.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Design;

namespace eClinic.Identity.Infrastructure.Persistence;

public sealed class IdentityDbContext : IdentityDbContext<ApplicationUser, ApplicationRole, Guid>
{
    public const string SchemaName = "identity";
    private readonly ITenantContext? _tenantContext;

    public IdentityDbContext(DbContextOptions<IdentityDbContext> options, ITenantContext? tenantContext = null)
        : base(options)
    {
        _tenantContext = tenantContext;
    }

    public DbSet<Permission> Permissions => Set<Permission>();
    public DbSet<RolePermission> RolePermissions => Set<RolePermission>();
    public DbSet<RefreshToken> RefreshTokens => Set<RefreshToken>();
    public DbSet<UserSession> UserSessions => Set<UserSession>();
    public DbSet<LoginHistory> LoginHistories => Set<LoginHistory>();
    public DbSet<SecurityEvent> SecurityEvents => Set<SecurityEvent>();

    protected override void OnModelCreating(ModelBuilder builder)
    {
        base.OnModelCreating(builder);
        builder.HasDefaultSchema(SchemaName);
        builder.ApplyConfigurationsFromAssembly(typeof(IdentityDbContext).Assembly);

        // Fail-closed tenant-scoped filtering for authenticated non-SuperAdmin queries.
        // Authentication flows (Login/Refresh/Seed) explicitly use IgnoreQueryFilters() where needed.
        builder.Entity<ApplicationUser>().HasQueryFilter(u =>
            _tenantContext == null || !_tenantContext.IsAuthenticated
                ? true
                : _tenantContext.IsSuperAdmin || (_tenantContext.TenantId.HasValue && u.TenantId == _tenantContext.TenantId.Value));

        builder.Entity<ApplicationRole>().HasQueryFilter(r =>
            _tenantContext == null || !_tenantContext.IsAuthenticated
                ? true
                : _tenantContext.IsSuperAdmin || r.IsSystemRole || (_tenantContext.TenantId.HasValue && r.TenantId == _tenantContext.TenantId.Value));

        builder.Entity<UserSession>().HasQueryFilter(s =>
            _tenantContext == null || !_tenantContext.IsAuthenticated
                ? true
                : _tenantContext.IsSuperAdmin || (_tenantContext.TenantId.HasValue && s.TenantId == _tenantContext.TenantId.Value));

        builder.Entity<LoginHistory>().HasQueryFilter(l =>
            _tenantContext == null || !_tenantContext.IsAuthenticated
                ? true
                : _tenantContext.IsSuperAdmin || (_tenantContext.TenantId.HasValue && l.TenantId == _tenantContext.TenantId.Value));

        builder.Entity<SecurityEvent>().HasQueryFilter(e =>
            _tenantContext == null || !_tenantContext.IsAuthenticated
                ? true
                : _tenantContext.IsSuperAdmin || (_tenantContext.TenantId.HasValue && e.TenantId == _tenantContext.TenantId.Value));
    }
}

public sealed class IdentityDbContextFactory : IDesignTimeDbContextFactory<IdentityDbContext>
{
    public IdentityDbContext CreateDbContext(string[] args)
    {
        var connStr = Environment.GetEnvironmentVariable("ECLINIC_IDENTITY_DB")
            ?? Environment.GetEnvironmentVariable("ECLINIC_DEFAULT_DB")
            ?? "Host=localhost;Port=5432;Database=eclinic_erp;Username=postgres;Password=postgres";

        var optionsBuilder = new DbContextOptionsBuilder<IdentityDbContext>();
        optionsBuilder.UseNpgsql(connStr, npgsql =>
            npgsql.MigrationsHistoryTable("__EFMigrationsHistory", IdentityDbContext.SchemaName));

        return new IdentityDbContext(optionsBuilder.Options);
    }
}
