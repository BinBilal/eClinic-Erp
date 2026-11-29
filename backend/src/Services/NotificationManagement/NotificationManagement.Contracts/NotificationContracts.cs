namespace eClinic.NotificationManagement.Contracts;

public sealed record CreateInAppNotificationRequest(
    Guid? TenantId,
    Guid? TargetUserId,
    string Title,
    string Message,
    string Severity = "info",
    string Category = "System");

public sealed record InAppNotificationDto(
    Guid Id,
    Guid? TenantId,
    Guid? TargetUserId,
    string Title,
    string Message,
    string Severity,
    string Category,
    bool IsRead,
    DateTime? ReadAtUtc,
    DateTime CreatedAtUtc);
