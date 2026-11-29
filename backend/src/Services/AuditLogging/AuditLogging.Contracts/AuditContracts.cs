namespace eClinic.AuditLogging.Contracts;

public sealed record AuditTrailEntryDto(
    Guid Id,
    Guid? TenantId,
    string Scope,
    Guid? ActorUserId,
    string ActorEmail,
    string ActorRole,
    string Module,
    string Action,
    string Resource,
    string ResourceId,
    string Description,
    DateTime TimestampUtc);

public sealed record RecentActionDto(
    Guid Id,
    string Module,
    string Action,
    string Resource,
    string ActorEmail,
    string Description,
    DateTime TimestampUtc);
