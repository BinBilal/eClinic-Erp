using System.Net.Http.Headers;
using System.Net.Http.Json;
using eClinic.SharedContracts.Events;
using eClinic.SharedKernel.Results;
using eClinic.SharedKernel.Tenancy;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

namespace eClinic.ServiceDefaults;

public sealed class InternalServiceUrls
{
    public string Identity { get; set; } = "http://localhost:5001";
    public string TenantManagement { get; set; } = "http://localhost:5002";
    public string PlatformAdministration { get; set; } = "http://localhost:5003";
    public string PharmacyManagement { get; set; } = "http://localhost:5004";
    public string PharmaceuticalManagement { get; set; } = "http://localhost:5005";
    public string ProductManagement { get; set; } = "http://localhost:5006";
    public string InventoryManagement { get; set; } = "http://localhost:5007";
    public string SalesManagement { get; set; } = "http://localhost:5008";
    public string PurchasingManagement { get; set; } = "http://localhost:5009";
    public string FinanceManagement { get; set; } = "http://localhost:5010";
    public string CustomerManagement { get; set; } = "http://localhost:5011";
    public string LaboratoryManagement { get; set; } = "http://localhost:5012";
    public string NotificationManagement { get; set; } = "http://localhost:5013";
    public string ReportingManagement { get; set; } = "http://localhost:5014";
    public string AuditLogging { get; set; } = "http://localhost:5015";
    public string FileManagement { get; set; } = "http://localhost:5016";
}

public sealed record CreateInternalNotificationCommand(
    Guid? TenantId,
    Guid? TargetUserId,
    string Title,
    string Message,
    string Severity);

public interface IAuditEventClient
{
    Task PublishAsync(AuditEventMessage message, CancellationToken ct = default);
}

public interface IInAppNotificationClient
{
    Task SendAsync(CreateInternalNotificationCommand command, CancellationToken ct = default);
}

public sealed class ServiceForwardingHandler(
    IHttpContextAccessor httpContextAccessor,
    IConfiguration configuration,
    IHostEnvironment environment) : DelegatingHandler
{
    protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
    {
        var context = httpContextAccessor.HttpContext;
        if (context is not null)
        {
            if (context.Request.Headers.TryGetValue("Authorization", out var authHeader) &&
                AuthenticationHeaderValue.TryParse(authHeader.FirstOrDefault(), out var parsedAuth))
            {
                request.Headers.Authorization = parsedAuth;
            }

            if (context.Request.Headers.TryGetValue("X-Correlation-Id", out var corr))
            {
                request.Headers.TryAddWithoutValidation("X-Correlation-Id", corr.ToArray());
            }
        }

        var internalKey = configuration["InternalService:Key"];
        if (string.IsNullOrWhiteSpace(internalKey) && environment.IsDevelopment())
        {
            internalKey = "eClinic-Dev-Internal-Service-Key-Change-In-Prod";
        }

        if (!string.IsNullOrWhiteSpace(internalKey))
        {
            request.Headers.TryAddWithoutValidation(RequireInternalServiceKeyAttribute.HeaderName, internalKey);
        }

        return base.SendAsync(request, cancellationToken);
    }
}

public sealed class HttpAuditEventClient(
    HttpClient httpClient,
    ILogger<HttpAuditEventClient> logger) : IAuditEventClient
{
    public async Task PublishAsync(AuditEventMessage message, CancellationToken ct = default)
    {
        try
        {
            using var response = await httpClient.PostAsJsonAsync("/api/audit/internal", message, ct);
            if (!response.IsSuccessStatusCode)
            {
                logger.LogWarning("AuditLogging returned {StatusCode} for {Module}/{Action}", response.StatusCode, message.Module, message.Action);
            }
        }
        catch (Exception ex)
        {
            logger.LogWarning(ex, "AuditLogging unavailable while recording {Module}/{Action}", message.Module, message.Action);
        }
    }
}

public sealed class HttpInAppNotificationClient(
    HttpClient httpClient,
    ILogger<HttpInAppNotificationClient> logger) : IInAppNotificationClient
{
    public async Task SendAsync(CreateInternalNotificationCommand command, CancellationToken ct = default)
    {
        try
        {
            using var response = await httpClient.PostAsJsonAsync("/api/notifications/internal", command, ct);
            if (!response.IsSuccessStatusCode)
            {
                logger.LogWarning("NotificationManagement returned {StatusCode} for {Title}", response.StatusCode, command.Title);
            }
        }
        catch (Exception ex)
        {
            logger.LogWarning(ex, "NotificationManagement unavailable while sending {Title}", command.Title);
        }
    }
}

public static class InternalClientRegistrationExtensions
{
    public static IServiceCollection AddEClinicInternalClients(
        this IServiceCollection services,
        IConfiguration configuration)
    {
        var urls = configuration.GetSection("Services").Get<InternalServiceUrls>() ?? new InternalServiceUrls();
        services.AddSingleton(urls);
        services.AddTransient<ServiceForwardingHandler>();

        services.AddHttpClient<IAuditEventClient, HttpAuditEventClient>(c =>
        {
            c.BaseAddress = new Uri(urls.AuditLogging);
            c.Timeout = TimeSpan.FromSeconds(15);
        }).AddHttpMessageHandler<ServiceForwardingHandler>();

        services.AddHttpClient<IInAppNotificationClient, HttpInAppNotificationClient>(c =>
        {
            c.BaseAddress = new Uri(urls.NotificationManagement);
            c.Timeout = TimeSpan.FromSeconds(15);
        }).AddHttpMessageHandler<ServiceForwardingHandler>();

        return services;
    }

    public static IActionResult ToActionResult<T>(this Result<T> result, Func<T, IActionResult>? onSuccess = null)
    {
        if (result.IsSuccess)
            return onSuccess is not null ? onSuccess(result.Value) : new OkObjectResult(result.Value);

        return new ObjectResult(new ProblemDetails
        {
            Status = result.Error.StatusCode,
            Title = result.Error.Code,
            Detail = result.Error.Message
        })
        {
            StatusCode = result.Error.StatusCode
        };
    }

    public static IActionResult ToActionResult(this Result result, string? successMessage = null)
    {
        if (result.IsSuccess)
            return new OkObjectResult(new { success = true, message = successMessage });

        return new ObjectResult(new ProblemDetails
        {
            Status = result.Error.StatusCode,
            Title = result.Error.Code,
            Detail = result.Error.Message
        })
        {
            StatusCode = result.Error.StatusCode
        };
    }
}
