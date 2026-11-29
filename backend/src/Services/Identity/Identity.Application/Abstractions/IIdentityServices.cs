using eClinic.Identity.Contracts.Requests;
using eClinic.Identity.Contracts.Responses;
using eClinic.Identity.Domain.Entities;
using eClinic.Identity.Domain.Enums;
using eClinic.SharedKernel.Results;

namespace eClinic.Identity.Application.Abstractions;

public sealed record GeneratedJwtToken(string AccessToken, DateTime ExpiresAtUtc, string TokenId);

public sealed record GeneratedRefreshToken(string PlainTextToken, string TokenHash, DateTime ExpiresAtUtc);

public interface IJwtTokenService
{
    GeneratedJwtToken GenerateAccessToken(
        ApplicationUser user,
        IReadOnlyList<string> roles,
        IReadOnlyList<string> permissions);
}

public interface IRefreshTokenService
{
    GeneratedRefreshToken CreateRefreshToken(string ipAddress, string deviceInfo);
    Task<Result<(ApplicationUser User, RefreshToken NewToken, string PlainNewToken)>> RotateRefreshTokenAsync(
        string plainRefreshToken,
        string ipAddress,
        CancellationToken ct = default);
    Task<Result> RevokeRefreshTokenAsync(
        string plainRefreshToken,
        string reason,
        string ipAddress,
        CancellationToken ct = default);
}

public interface ICurrentUserService
{
    Guid? UserId { get; }
    string? Email { get; }
    Guid? TenantId { get; }
    bool IsSuperAdmin { get; }
    bool IsAuthenticated { get; }
}

public interface IPasswordService
{
    Task<Result> ChangePasswordAsync(Guid userId, ChangePasswordRequest request, CancellationToken ct = default);
    Task<Result> CompleteFirstLoginPasswordChangeAsync(Guid userId, CompleteFirstLoginRequest request, CancellationToken ct = default);
    Task<Result> ResetPasswordAsync(ResetPasswordRequest request, CancellationToken ct = default);
    Task<Result> ForcePasswordChangeAsync(Guid userId, CancellationToken ct = default);
}

public interface IAuthService
{
    Task<Result<AuthResponse>> LoginAsync(LoginRequest request, string ipAddress, string userAgent, CancellationToken ct = default);
    Task<Result> LogoutAsync(Guid userId, string? refreshToken, string ipAddress, CancellationToken ct = default);
    Task<Result<AuthResponse>> RefreshAsync(RefreshTokenRequest request, string ipAddress, CancellationToken ct = default);
    Task<Result> RevokeAsync(RevokeTokenRequest request, string ipAddress, CancellationToken ct = default);
    Task<Result<UserDto>> GetCurrentUserAsync(Guid userId, CancellationToken ct = default);
}

public interface IUserService
{
    Task<Result<IReadOnlyList<UserDto>>> GetUsersAsync(Guid? scopeTenantId, CancellationToken ct = default);
    Task<Result<UserDto>> GetUserByIdAsync(Guid userId, CancellationToken ct = default);
    Task<Result<UserDto>> CreateUserAsync(CreateUserRequest request, CancellationToken ct = default);
    Task<Result<UserDto>> ProvisionTenantAdminInternalAsync(CreateUserRequest request, CancellationToken ct = default);
    Task<Result<UserDto>> UpdateUserAsync(Guid userId, UpdateUserRequest request, CancellationToken ct = default);
    Task<Result> SetActiveStateAsync(Guid userId, bool isActive, CancellationToken ct = default);
    Task<Result> AssignRoleAsync(Guid userId, string roleName, CancellationToken ct = default);
}

public interface IRoleService
{
    Task<Result<IReadOnlyList<RoleDto>>> GetRolesAsync(CancellationToken ct = default);
    Task<Result<RoleDto>> CreateRoleAsync(CreateRoleRequest request, CancellationToken ct = default);
    Task<Result<RoleDto>> UpdateRoleAsync(Guid roleId, UpdateRoleRequest request, CancellationToken ct = default);
    Task<Result> DeleteRoleAsync(Guid roleId, CancellationToken ct = default);
    Task<Result<RoleDto>> AssignPermissionsAsync(Guid roleId, AssignPermissionsRequest request, CancellationToken ct = default);
}

public interface IPermissionService
{
    Task<IReadOnlyList<PermissionDto>> GetAllPermissionsAsync(CancellationToken ct = default);
}

public interface ISessionService
{
    Task<IReadOnlyList<SessionDto>> GetUserSessionsAsync(Guid userId, CancellationToken ct = default);
    Task<Result> RevokeSessionAsync(Guid userId, Guid sessionId, CancellationToken ct = default);
}

public interface IIdentityAuditPublisher
{
    Task RecordSecurityEventAsync(
        Guid? userId,
        Guid? tenantId,
        SecurityEventType eventType,
        string description,
        string ipAddress,
        CancellationToken ct = default);
}
