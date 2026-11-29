using eClinic.AuditLogging.Infrastructure;
using eClinic.Observability;
using eClinic.ServiceDefaults;

var builder = WebApplication.CreateBuilder(args);

builder.Host.UseEClinicSerilog("eClinic.AuditLogging.Api");
builder.Services.AddAuditLoggingInfrastructure(builder.Configuration);
builder.Services.AddEClinicServiceDefaults(builder.Configuration, "AuditLogging Service", builder.Environment);

var app = builder.Build();
app.UseCorrelationId();
app.UseEClinicServiceDefaults();
app.Run();

namespace eClinic.AuditLogging.Api
{
    public partial class Program;
}
