using eClinic.Identity.Api.Configuration;
using eClinic.Identity.Infrastructure;
using eClinic.Identity.Infrastructure.Persistence;
using eClinic.Observability;
using eClinic.ServiceDefaults;

var builder = WebApplication.CreateBuilder(args);

builder.Host.UseEClinicSerilog("eClinic.Identity.Api");

builder.Services.Configure<JwtOptions>(builder.Configuration.GetSection(JwtOptions.SectionName));
builder.Services.Configure<SecurityOptions>(builder.Configuration.GetSection(SecurityOptions.SectionName));

builder.Services.AddIdentityInfrastructure(builder.Configuration);
builder.Services.AddEClinicServiceDefaults(builder.Configuration, "Identity Service", builder.Environment);

var app = builder.Build();

app.UseCorrelationId();
app.UseEClinicServiceDefaults();

if (args.Contains("--seed-reference") || args.Contains("--seed"))
{
    await IdentitySeeder.SeedReferenceDataAsync(app.Services);
    if (!args.Contains("--run") && !args.Contains("--provision-initial")) return;
}

if (args.Contains("--provision-initial"))
{
    await IdentitySeeder.ProvisionInitialAccountsFromConfigAsync(
        app.Services,
        app.Configuration,
        app.Logger);
    if (!args.Contains("--run")) return;
}
else
{
    await IdentitySeeder.ProvisionSuperAdminOnStartupAsync(
        app.Services,
        app.Configuration,
        app.Logger);
}

app.Run();

namespace eClinic.Identity.Api
{
    public partial class Program;
}
