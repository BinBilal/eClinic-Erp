namespace eClinic.Identity.Contracts.Events;

public sealed record UserAuthenticatedIntegrationEvent(
    Guid UserId,
    string Email,
    Guid? TenantId,
    DateTime OccurredAtUtc);

public sealed record UserCreatedIntegrationEvent(
    Guid UserId,
    string Email,
    Guid? TenantId,
    DateTime OccurredAtUtc);

public sealed record PasswordChangedIntegrationEvent(
    Guid UserId,
    Guid? TenantId,
    bool WasFirstLoginForcedChange,
    DateTime OccurredAtUtc);
