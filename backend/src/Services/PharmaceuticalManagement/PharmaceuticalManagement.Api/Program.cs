using eClinic.Observability;
using eClinic.PharmaceuticalManagement.Infrastructure;
using eClinic.ServiceDefaults;

var builder = WebApplication.CreateBuilder(args);

builder.Host.UseEClinicSerilog("eClinic.PharmaceuticalManagement.Api");
builder.Services.AddPharmaceuticalManagementInfrastructure(builder.Configuration);
builder.Services.AddEClinicServiceDefaults(builder.Configuration, "PharmaceuticalManagement Service", builder.Environment);

var app = builder.Build();
app.UseCorrelationId();
app.UseEClinicServiceDefaults();
app.Run();

namespace eClinic.PharmaceuticalManagement.Api
{
    public partial class Program;
}
