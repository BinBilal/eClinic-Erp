using eClinic.SharedKernel.Primitives;

namespace eClinic.ReportingManagement.Domain.Entities;

public class ReportExecutionLog : Entity, ISoftDeletable
{
    public Guid? TenantId { get; set; }
    public string Scope { get; set; } = string.Empty; // super_admin | pharmacy | pharmaceutical
    public string ReportCode { get; set; } = string.Empty;
    public string ReportTitle { get; set; } = string.Empty;
    public string PeriodFilter { get; set; } = "monthly";
    public Guid? RequestedByUserId { get; set; }
    public string RequestedByEmail { get; set; } = string.Empty;
    public DateTime ExecutedAtUtc { get; set; } = DateTime.UtcNow;
    public bool IsDeleted { get; set; }
    public DateTime? DeletedAtUtc { get; set; }
}
