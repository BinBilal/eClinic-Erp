using eClinic.NotificationManagement.Application;
using eClinic.NotificationManagement.Contracts;
using eClinic.ServiceDefaults;
using eClinic.SharedContracts.Authorization;
using eClinic.SharedContracts.Tenancy;
using FluentValidation;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace eClinic.NotificationManagement.Api.Controllers;

[ApiController]
[Route("api/notifications")]
[Authorize]
public sealed class NotificationsController(INotificationService notificationService) : ControllerBase
{
    [HttpGet]
    [RequirePermission(Permissions.NotificationsRead)]
    public async Task<IActionResult> GetAll(
        [FromQuery] bool unreadOnly = false,
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 50,
        CancellationToken ct = default)
    {
        var res = await notificationService.GetNotificationsAsync(unreadOnly, page, pageSize, ct);
        return res.IsSuccess ? Ok(new ApiResponse<PagedResponse<InAppNotificationDto>>(true, res.Value)) : res.ToActionResult();
    }

    [HttpGet("unread-count")]
    [RequirePermission(Permissions.NotificationsRead)]
    public async Task<IActionResult> GetUnreadCount(CancellationToken ct)
    {
        var res = await notificationService.GetUnreadCountAsync(ct);
        return res.IsSuccess ? Ok(new ApiResponse<int>(true, res.Value)) : res.ToActionResult();
    }

    [HttpPost]
    [RequirePermission(Permissions.NotificationsManage)]
    public async Task<IActionResult> Create(
        [FromBody] CreateInAppNotificationRequest request,
        [FromServices] IValidator<CreateInAppNotificationRequest> validator,
        CancellationToken ct)
    {
        var validation = await validator.ValidateAsync(request, ct);
        if (!validation.IsValid)
            return ValidationProblem(new ValidationProblemDetails(validation.ToDictionary()));

        var res = await notificationService.CreateAsync(request, ct);
        return res.IsSuccess ? Ok(new ApiResponse<InAppNotificationDto>(true, res.Value)) : res.ToActionResult();
    }

    [HttpPost("internal")]
    [AllowAnonymous]
    [RequireInternalServiceKey]
    public async Task<IActionResult> CreateInternal([FromBody] CreateInAppNotificationRequest request, CancellationToken ct)
    {
        var res = await notificationService.CreateInternalAsync(request, ct);
        return res.IsSuccess ? Ok(new ApiResponse<InAppNotificationDto>(true, res.Value)) : res.ToActionResult();
    }

    [HttpPost("{id:guid}/read")]
    [RequirePermission(Permissions.NotificationsRead)]
    public async Task<IActionResult> MarkAsRead(Guid id, CancellationToken ct)
    {
        var res = await notificationService.MarkAsReadAsync(id, ct);
        return res.ToActionResult("Notification marked as read.");
    }

    [HttpPost("read-all")]
    [RequirePermission(Permissions.NotificationsRead)]
    public async Task<IActionResult> MarkAllAsRead(CancellationToken ct)
    {
        var res = await notificationService.MarkAllAsReadAsync(ct);
        return res.ToActionResult("All notifications marked as read.");
    }
}
