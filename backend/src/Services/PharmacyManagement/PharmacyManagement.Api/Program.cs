using eClinic.Observability;
using eClinic.PharmacyManagement.Infrastructure;
using eClinic.ServiceDefaults;

var builder = WebApplication.CreateBuilder(args);

builder.Host.UseEClinicSerilog("eClinic.PharmacyManagement.Api");
builder.Services.AddPharmacyManagementInfrastructure(builder.Configuration);
builder.Services.AddEClinicServiceDefaults(builder.Configuration, "PharmacyManagement Service", builder.Environment);

var app = builder.Build();
app.UseCorrelationId();
app.UseEClinicServiceDefaults();
app.Run();

namespace eClinic.PharmacyManagement.Api
{
    public partial class Program;
}
