using eClinic.Observability;
using eClinic.ReportingManagement.Infrastructure;
using eClinic.ServiceDefaults;

var builder = WebApplication.CreateBuilder(args);

builder.Host.UseEClinicSerilog("eClinic.ReportingManagement.Api");
builder.Services.AddReportingManagementInfrastructure(builder.Configuration);
builder.Services.AddEClinicServiceDefaults(builder.Configuration, "ReportingManagement Service", builder.Environment);

var app = builder.Build();
app.UseCorrelationId();
app.UseEClinicServiceDefaults();
app.Run();

namespace eClinic.ReportingManagement.Api
{
    public partial class Program;
}
