using eClinic.Observability;
using eClinic.InventoryManagement.Infrastructure;
using eClinic.ServiceDefaults;

var builder = WebApplication.CreateBuilder(args);

builder.Host.UseEClinicSerilog("eClinic.InventoryManagement.Api");
builder.Services.AddInventoryManagementInfrastructure(builder.Configuration);
builder.Services.AddEClinicServiceDefaults(builder.Configuration, "InventoryManagement Service", builder.Environment);

var app = builder.Build();
app.UseCorrelationId();
app.UseEClinicServiceDefaults();
app.Run();

namespace eClinic.InventoryManagement.Api
{
    public partial class Program;
}
