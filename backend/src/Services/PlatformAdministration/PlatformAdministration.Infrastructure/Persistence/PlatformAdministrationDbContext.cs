using eClinic.PlatformAdministration.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Design;

namespace eClinic.PlatformAdministration.Infrastructure.Persistence;

public sealed class PlatformAdministrationDbContext(
    DbContextOptions<PlatformAdministrationDbContext> options) : DbContext(options)
{
    public const string SchemaName = "platform_admin";

    public DbSet<BusinessApplication> BusinessApplications => Set<BusinessApplication>();
    public DbSet<PlatformSetting> PlatformSettings => Set<PlatformSetting>();
    public DbSet<CredentialDispatchLog> CredentialDispatchLogs => Set<CredentialDispatchLog>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        modelBuilder.HasDefaultSchema(SchemaName);

        modelBuilder.Entity<BusinessApplication>(b =>
        {
            b.ToTable("business_applications");
            b.HasKey(x => x.Id);
            b.Property(x => x.ReferenceNumber).HasMaxLength(40).IsRequired();
            b.Property(x => x.BusinessName).HasMaxLength(180).IsRequired();
            b.Property(x => x.OwnerName).HasMaxLength(140).IsRequired();
            b.Property(x => x.Email).HasMaxLength(200).IsRequired();
            b.Property(x => x.Phone).HasMaxLength(40).IsRequired();
            b.Property(x => x.City).HasMaxLength(100).IsRequired();
            b.Property(x => x.Address).HasMaxLength(260).IsRequired();
            b.Property(x => x.RegistrationNumber).HasMaxLength(80).IsRequired();
            b.Property(x => x.LicenseNumber).HasMaxLength(80).IsRequired();
            b.Property(x => x.WhatsAppCredentialDispatchStatus).HasMaxLength(60).IsRequired();
            b.HasIndex(x => x.ReferenceNumber).IsUnique();
            b.HasIndex(x => x.Status);
        });

        modelBuilder.Entity<PlatformSetting>(b =>
        {
            b.ToTable("platform_settings");
            b.HasKey(x => x.Id);
            b.Property(x => x.PlatformName).HasMaxLength(160).IsRequired();
            b.Property(x => x.SupportEmail).HasMaxLength(200).IsRequired();
            b.Property(x => x.SupportPhone).HasMaxLength(40).IsRequired();
        });

        modelBuilder.Entity<CredentialDispatchLog>(b =>
        {
            b.ToTable("credential_dispatch_logs");
            b.HasKey(x => x.Id);
            b.Property(x => x.RecipientPhone).HasMaxLength(40).IsRequired();
            b.Property(x => x.RecipientEmail).HasMaxLength(200).IsRequired();
            b.Property(x => x.Channel).HasMaxLength(60).IsRequired();
            b.Property(x => x.DeliveryStatus).HasMaxLength(60).IsRequired();
        });
    }
}

public sealed class PlatformAdministrationDbContextFactory : IDesignTimeDbContextFactory<PlatformAdministrationDbContext>
{
    public PlatformAdministrationDbContext CreateDbContext(string[] args)
    {
        var connStr = Environment.GetEnvironmentVariable("ECLINIC_DEFAULT_DB")
            ?? "Host=localhost;Port=5432;Database=eclinic_erp;Username=postgres;Password=postgres";

        var builder = new DbContextOptionsBuilder<PlatformAdministrationDbContext>();
        builder.UseNpgsql(connStr, npgsql =>
            npgsql.MigrationsHistoryTable("__EFMigrationsHistory", PlatformAdministrationDbContext.SchemaName));
        return new PlatformAdministrationDbContext(builder.Options);
    }
}
