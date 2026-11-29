using eClinic.Observability;
using eClinic.PlatformAdministration.Infrastructure;
using eClinic.ServiceDefaults;

var builder = WebApplication.CreateBuilder(args);

builder.Host.UseEClinicSerilog("eClinic.PlatformAdministration.Api");
builder.Services.AddPlatformAdministrationInfrastructure(builder.Configuration);
builder.Services.AddEClinicServiceDefaults(builder.Configuration, "PlatformAdministration Service", builder.Environment);

var app = builder.Build();
app.UseCorrelationId();
app.UseEClinicServiceDefaults();
app.Run();

namespace eClinic.PlatformAdministration.Api
{
    public partial class Program;
}
