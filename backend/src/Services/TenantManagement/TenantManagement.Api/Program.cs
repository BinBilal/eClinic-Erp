using eClinic.Observability;
using eClinic.ServiceDefaults;
using eClinic.TenantManagement.Infrastructure;
using eClinic.TenantManagement.Infrastructure.Persistence;

var builder = WebApplication.CreateBuilder(args);

builder.Host.UseEClinicSerilog("eClinic.TenantManagement.Api");
builder.Services.AddTenantManagementInfrastructure(builder.Configuration);
builder.Services.AddEClinicServiceDefaults(builder.Configuration, "Tenant Management Service", builder.Environment);

var app = builder.Build();

app.UseCorrelationId();
app.UseEClinicServiceDefaults();

if (args.Contains("--provision-initial"))
{
    await TenantSeeder.ProvisionInitialTenantsFromConfigAsync(
        app.Services,
        app.Configuration,
        app.Logger);
    if (!args.Contains("--run")) return;
}
else if (args.Contains("--seed"))
{
    await TenantSeeder.SeedAsync(app.Services);
    if (!args.Contains("--run")) return;
}

app.Run();

namespace eClinic.TenantManagement.Api
{
    public partial class Program;
}
