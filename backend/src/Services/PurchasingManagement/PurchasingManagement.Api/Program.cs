using eClinic.Observability;
using eClinic.PurchasingManagement.Infrastructure;
using eClinic.ServiceDefaults;

var builder = WebApplication.CreateBuilder(args);

builder.Host.UseEClinicSerilog("eClinic.PurchasingManagement.Api");
builder.Services.AddPurchasingManagementInfrastructure(builder.Configuration);
builder.Services.AddEClinicServiceDefaults(builder.Configuration, "PurchasingManagement Service", builder.Environment);

var app = builder.Build();
app.UseCorrelationId();
app.UseEClinicServiceDefaults();
app.Run();

namespace eClinic.PurchasingManagement.Api
{
    public partial class Program;
}
