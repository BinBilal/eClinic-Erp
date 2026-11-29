using eClinic.PlatformAdministration.Application;
using eClinic.PlatformAdministration.Infrastructure.Persistence;
using eClinic.PlatformAdministration.Infrastructure.Services;
using eClinic.ServiceDefaults;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;

namespace eClinic.PlatformAdministration.Infrastructure;

public static class DependencyInjection
{
    public static IServiceCollection AddPlatformAdministrationInfrastructure(
        this IServiceCollection services,
        IConfiguration configuration)
    {
        var connectionString = configuration.GetConnectionString("PlatformAdministrationDb")
            ?? configuration.GetConnectionString("DefaultConnection")
            ?? "Host=localhost;Port=5432;Database=eclinic_erp;Username=postgres;Password=postgres";

        services.AddDbContext<PlatformAdministrationDbContext>(options =>
            options.UseNpgsql(connectionString, npgsql =>
                npgsql.MigrationsHistoryTable("__EFMigrationsHistory", PlatformAdministrationDbContext.SchemaName)));

        services.AddEClinicInternalClients(configuration);

        var urls = configuration.GetSection("Services").Get<InternalServiceUrls>() ?? new InternalServiceUrls();
        services.AddHttpClient<ITenantProvisioningClient, HttpTenantProvisioningClient>(c =>
        {
            c.BaseAddress = new Uri(urls.TenantManagement);
            c.Timeout = TimeSpan.FromSeconds(15);
        }).AddHttpMessageHandler<ServiceForwardingHandler>();

        services.AddHttpClient<IIdentityProvisioningClient, HttpIdentityProvisioningClient>(c =>
        {
            c.BaseAddress = new Uri(urls.Identity);
            c.Timeout = TimeSpan.FromSeconds(15);
        }).AddHttpMessageHandler<ServiceForwardingHandler>();

        services.AddScoped<IPlatformApplicationService, PlatformApplicationService>();
        services.AddPlatformAdministrationApplication();

        return services;
    }
}
