using eClinic.FileManagement.Infrastructure;
using eClinic.Observability;
using eClinic.ServiceDefaults;

var builder = WebApplication.CreateBuilder(args);

builder.Host.UseEClinicSerilog("eClinic.FileManagement.Api");
builder.Services.AddFileManagementInfrastructure(builder.Configuration);
builder.Services.AddEClinicServiceDefaults(builder.Configuration, "FileManagement Service", builder.Environment);

var app = builder.Build();
app.UseCorrelationId();
app.UseEClinicServiceDefaults();
app.Run();

namespace eClinic.FileManagement.Api
{
    public partial class Program;
}
