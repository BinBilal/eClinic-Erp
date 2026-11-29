using eClinic.FinanceManagement.Infrastructure;
using eClinic.Observability;
using eClinic.ServiceDefaults;

var builder = WebApplication.CreateBuilder(args);

builder.Host.UseEClinicSerilog("eClinic.FinanceManagement.Api");
builder.Services.AddFinanceManagementInfrastructure(builder.Configuration);
builder.Services.AddEClinicServiceDefaults(builder.Configuration, "FinanceManagement Service", builder.Environment);

var app = builder.Build();
app.UseCorrelationId();
app.UseEClinicServiceDefaults();
app.Run();

namespace eClinic.FinanceManagement.Api
{
    public partial class Program;
}
