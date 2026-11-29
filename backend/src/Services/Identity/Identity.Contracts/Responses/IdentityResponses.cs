using eClinic.SharedContracts.Tenancy;

namespace eClinic.Identity.Contracts.Responses;

public sealed record UserDto(
    Guid Id,
    string Email,
    string FullName,
    Guid? TenantId,
    TenantType TenantType,
    bool IsActive,
    bool MustChangePassword,
    IReadOnlyList<string> Roles,
    IReadOnlyList<string> Permissions,
    DateTime CreatedAtUtc,
    DateTime? LastLoginAtUtc);

public sealed record AuthResponse(
    string AccessToken,
    string RefreshToken,
    DateTime AccessTokenExpiresAtUtc,
    DateTime RefreshTokenExpiresAtUtc,
    bool MustChangePassword,
    UserDto User);

public sealed record RoleDto(
    Guid Id,
    string Name,
    string Description,
    bool IsSystemRole,
    Guid? TenantId,
    IReadOnlyList<string> Permissions);

public sealed record PermissionDto(Guid Id, string Code, string Module, string Description);

public sealed record SessionDto(
    Guid Id,
    Guid UserId,
    Guid? TenantId,
    string IpAddress,
    string UserAgent,
    DateTime StartedAtUtc,
    DateTime LastActivityAtUtc,
    bool IsRevoked);

public sealed record LoginHistoryDto(
    Guid Id,
    Guid? UserId,
    string AttemptedEmail,
    bool Succeeded,
    string? FailureReason,
    string IpAddress,
    DateTime OccurredAtUtc);

public sealed record SecurityEventDto(
    Guid Id,
    Guid? UserId,
    Guid? TenantId,
    string EventType,
    string Description,
    string IpAddress,
    DateTime OccurredAtUtc);
