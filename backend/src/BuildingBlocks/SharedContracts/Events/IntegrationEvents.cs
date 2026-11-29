using eClinic.SharedContracts.Tenancy;

namespace eClinic.SharedContracts.Events;

public sealed record TenantProvisionedEvent(
    Guid TenantId,
    string BusinessName,
    TenantType BusinessType,
    string AdminEmail,
    string AdminFullName,
    DateTime OccurredAtUtc);

public sealed record AuditEventMessage(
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
