using eClinic.SharedKernel.Primitives;

namespace eClinic.AuditLogging.Domain.Entities;

public class AuditTrailEntry : Entity, ISoftDeletable
{
    public Guid? TenantId { get; set; }
    public string Scope { get; set; } = "super_admin"; // super_admin | tenant | pharmacy | pharmaceutical
    public Guid? ActorUserId { get; set; }
    public string ActorEmail { get; set; } = string.Empty;
    public string ActorRole { get; set; } = string.Empty;
    public string Module { get; set; } = string.Empty;
    public string Action { get; set; } = string.Empty;
    public string Resource { get; set; } = string.Empty;
    public string ResourceId { get; set; } = string.Empty;
    public string Description { get; set; } = string.Empty;
    public DateTime TimestampUtc { get; set; } = DateTime.UtcNow;
    public bool IsDeleted { get; set; }
    public DateTime? DeletedAtUtc { get; set; }
}
