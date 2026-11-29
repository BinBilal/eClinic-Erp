using eClinic.Observability;
using eClinic.SalesManagement.Infrastructure;
using eClinic.ServiceDefaults;

var builder = WebApplication.CreateBuilder(args);

builder.Host.UseEClinicSerilog("eClinic.SalesManagement.Api");
builder.Services.AddSalesManagementInfrastructure(builder.Configuration);
builder.Services.AddEClinicServiceDefaults(builder.Configuration, "SalesManagement Service", builder.Environment);

var app = builder.Build();
app.UseCorrelationId();
app.UseEClinicServiceDefaults();
app.Run();

namespace eClinic.SalesManagement.Api
{
    public partial class Program;
}
