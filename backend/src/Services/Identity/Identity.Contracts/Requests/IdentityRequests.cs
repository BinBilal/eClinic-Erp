using eClinic.SharedContracts.Tenancy;

namespace eClinic.Identity.Contracts.Requests;

public sealed record LoginRequest(string Email, string Password, string? DeviceInfo = null);

public sealed record RefreshTokenRequest(string RefreshToken);

public sealed record RevokeTokenRequest(string RefreshToken, string? Reason = null);

public sealed record ChangePasswordRequest(string CurrentPassword, string NewPassword);

public sealed record CompleteFirstLoginRequest(string CurrentPassword, string NewPassword);

public sealed record ResetPasswordRequest(Guid UserId, string NewTemporaryPassword, bool ForceChangeOnNextLogin = true);

public sealed record CreateUserRequest(
    string Email,
    string FullName,
    string Password,
    Guid? TenantId,
    TenantType TenantType,
    IReadOnlyList<string> Roles,
    bool MustChangePassword = true);

public sealed record UpdateUserRequest(string FullName, bool IsActive);

public sealed record AssignRoleRequest(string RoleName);

public sealed record CreateRoleRequest(string Name, string Description, Guid? TenantId = null);

public sealed record UpdateRoleRequest(string Name, string Description);

public sealed record AssignPermissionsRequest(IReadOnlyList<string> PermissionCodes);
