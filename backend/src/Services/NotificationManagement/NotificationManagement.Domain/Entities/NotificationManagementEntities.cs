using eClinic.SharedKernel.Primitives;

namespace eClinic.NotificationManagement.Domain.Entities;

public class InAppNotification : AggregateRoot, ISoftDeletable
{
    public Guid? TenantId { get; set; }
    public Guid? TargetUserId { get; set; }
    public string Title { get; set; } = string.Empty;
    public string Message { get; set; } = string.Empty;
    public string Severity { get; set; } = "info"; // info, warning, critical, success
    public string Category { get; set; } = "System"; // LowStock, NearExpiry, Application, System
    public bool IsRead { get; set; }
    public DateTime? ReadAtUtc { get; set; }
    public bool IsDeleted { get; set; }
    public DateTime? DeletedAtUtc { get; set; }
}
