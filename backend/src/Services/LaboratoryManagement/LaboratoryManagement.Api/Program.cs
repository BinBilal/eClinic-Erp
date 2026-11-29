using eClinic.LaboratoryManagement.Infrastructure;
using eClinic.Observability;
using eClinic.ServiceDefaults;

var builder = WebApplication.CreateBuilder(args);

builder.Host.UseEClinicSerilog("eClinic.LaboratoryManagement.Api");
builder.Services.AddLaboratoryManagementInfrastructure(builder.Configuration);
builder.Services.AddEClinicServiceDefaults(builder.Configuration, "LaboratoryManagement Service", builder.Environment);

var app = builder.Build();
app.UseCorrelationId();
app.UseEClinicServiceDefaults();
app.Run();

namespace eClinic.LaboratoryManagement.Api
{
    public partial class Program;
}
