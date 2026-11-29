using eClinic.Identity.Application;
using eClinic.Identity.Application.Abstractions;
using eClinic.Identity.Contracts.Requests;
using eClinic.Identity.Contracts.Responses;
using eClinic.Identity.Domain.Entities;
using eClinic.Identity.Domain.Enums;
using eClinic.Identity.Infrastructure.Persistence;
using eClinic.Identity.Infrastructure.Security;
using eClinic.SharedContracts.Authorization;
using eClinic.SharedContracts.Tenancy;
using eClinic.SharedKernel.Results;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;

namespace eClinic.Identity.Infrastructure.Identity;

public sealed class IdentityAuditPublisher(IdentityDbContext db) : IIdentityAuditPublisher
{
    public async Task RecordSecurityEventAsync(
        Guid? userId,
        Guid? tenantId,
        SecurityEventType eventType,
        string description,
        string ipAddress,
        CancellationToken ct = default)
    {
        db.SecurityEvents.Add(new SecurityEvent
        {
            UserId = userId,
            TenantId = tenantId,
            EventType = eventType,
            Description = description,
            IpAddress = ipAddress,
            OccurredAtUtc = DateTime.UtcNow
        });

        await db.SaveChangesAsync(ct);
    }
}

public sealed class AuthService(
    UserManager<ApplicationUser> userManager,
    SignInManager<ApplicationUser> signInManager,
    IdentityDbContext db,
    IJwtTokenService jwtTokenService,
    IRefreshTokenService refreshTokenService,
    IIdentityAuditPublisher auditPublisher) : IAuthService
{
    public async Task<Result<AuthResponse>> LoginAsync(
        LoginRequest request,
        string ipAddress,
        string userAgent,
        CancellationToken ct = default)
    {
        var email = request.Email.Trim().ToLowerInvariant();
        var normalized = email.ToUpperInvariant();
        var user = await db.Users
            .IgnoreQueryFilters()
            .FirstOrDefaultAsync(u => u.NormalizedEmail == normalized, ct);

        if (user is null)
        {
            db.LoginHistories.Add(new LoginHistory
            {
                AttemptedEmail = email,
                Succeeded = false,
                FailureReason = "Invalid credentials",
                IpAddress = ipAddress,
                UserAgent = userAgent
            });
            await db.SaveChangesAsync(ct);
            return Result.Failure<AuthResponse>(Error.Unauthorized("auth.invalid_credentials", "Invalid email or password."));
        }

        if (!user.IsActive)
        {
            db.LoginHistories.Add(new LoginHistory
            {
                UserId = user.Id,
                AttemptedEmail = email,
                TenantId = user.TenantId,
                Succeeded = false,
                FailureReason = "Account deactivated",
                IpAddress = ipAddress,
                UserAgent = userAgent
            });
            await db.SaveChangesAsync(ct);
            return Result.Failure<AuthResponse>(Error.Forbidden("auth.account_inactive", "This account has been deactivated."));
        }

        var check = await signInManager.CheckPasswordSignInAsync(user, request.Password, lockoutOnFailure: true);
        if (!check.Succeeded)
        {
            var reason = check.IsLockedOut ? "Account locked out" : "Invalid credentials";
            db.LoginHistories.Add(new LoginHistory
            {
                UserId = user.Id,
                AttemptedEmail = email,
                TenantId = user.TenantId,
                Succeeded = false,
                FailureReason = reason,
                IpAddress = ipAddress,
                UserAgent = userAgent
            });
            await auditPublisher.RecordSecurityEventAsync(
                user.Id,
                user.TenantId,
                SecurityEventType.LoginFailed,
                $"Failed login attempt ({reason}).",
                ipAddress,
                ct);
            return Result.Failure<AuthResponse>(Error.Unauthorized("auth.invalid_credentials", reason));
        }

        var (roles, permissions) = await ResolveRolesAndPermissionsAsync(user, ct);
        var jwt = jwtTokenService.GenerateAccessToken(user, roles, permissions);

        var session = new UserSession
        {
            UserId = user.Id,
            TenantId = user.TenantId,
            IpAddress = ipAddress,
            UserAgent = userAgent
        };
        db.UserSessions.Add(session);

        var generatedRefresh = refreshTokenService.CreateRefreshToken(ipAddress, request.DeviceInfo ?? userAgent);
        db.RefreshTokens.Add(new RefreshToken
        {
            UserId = user.Id,
            SessionId = session.Id,
            TokenHash = generatedRefresh.TokenHash,
            ExpiresAtUtc = generatedRefresh.ExpiresAtUtc,
            CreatedByIp = ipAddress,
            DeviceInfo = request.DeviceInfo ?? userAgent
        });

        user.LastLoginAtUtc = DateTime.UtcNow;
        await userManager.UpdateAsync(user);

        db.LoginHistories.Add(new LoginHistory
        {
            UserId = user.Id,
            AttemptedEmail = email,
            TenantId = user.TenantId,
            Succeeded = true,
            IpAddress = ipAddress,
            UserAgent = userAgent
        });

        await auditPublisher.RecordSecurityEventAsync(
            user.Id,
            user.TenantId,
            SecurityEventType.LoginSucceeded,
            "User authenticated successfully.",
            ipAddress,
            ct);

        await db.SaveChangesAsync(ct);

        return Result.Success(new AuthResponse(
            jwt.AccessToken,
            generatedRefresh.PlainTextToken,
            jwt.ExpiresAtUtc,
            generatedRefresh.ExpiresAtUtc,
            user.MustChangePassword,
            user.ToDto(roles, permissions)));
    }

    public async Task<Result> LogoutAsync(
        Guid userId,
        string? refreshToken,
        string ipAddress,
        CancellationToken ct = default)
    {
        if (!string.IsNullOrWhiteSpace(refreshToken))
        {
            await refreshTokenService.RevokeRefreshTokenAsync(refreshToken, "User logout", ipAddress, ct);
        }

        var user = await db.Users.IgnoreQueryFilters().AsNoTracking().FirstOrDefaultAsync(u => u.Id == userId, ct);
        var activeSessions = await db.UserSessions
            .IgnoreQueryFilters()
            .Where(s => s.UserId == userId && !s.IsRevoked)
            .ToListAsync(ct);

        foreach (var s in activeSessions)
        {
            s.IsRevoked = true;
            s.EndedAtUtc = DateTime.UtcNow;
        }

        await auditPublisher.RecordSecurityEventAsync(
            userId,
            user?.TenantId,
            SecurityEventType.Logout,
            "User signed out.",
            ipAddress,
            ct);

        await db.SaveChangesAsync(ct);
        return Result.Success();
    }

    public async Task<Result<AuthResponse>> RefreshAsync(
        RefreshTokenRequest request,
        string ipAddress,
        CancellationToken ct = default)
    {
        var rotation = await refreshTokenService.RotateRefreshTokenAsync(request.RefreshToken, ipAddress, ct);
        if (rotation.IsFailure)
            return Result.Failure<AuthResponse>(rotation.Error);

        var (user, newRefreshEntity, plainNewToken) = rotation.Value;
        var (roles, permissions) = await ResolveRolesAndPermissionsAsync(user, ct);
        var jwt = jwtTokenService.GenerateAccessToken(user, roles, permissions);

        return Result.Success(new AuthResponse(
            jwt.AccessToken,
            plainNewToken,
            jwt.ExpiresAtUtc,
            newRefreshEntity.ExpiresAtUtc,
            user.MustChangePassword,
            user.ToDto(roles, permissions)));
    }

    public Task<Result> RevokeAsync(RevokeTokenRequest request, string ipAddress, CancellationToken ct = default) =>
        refreshTokenService.RevokeRefreshTokenAsync(
            request.RefreshToken,
            request.Reason ?? "Manual revocation",
            ipAddress,
            ct);

    public async Task<Result<UserDto>> GetCurrentUserAsync(Guid userId, CancellationToken ct = default)
    {
        var user = await db.Users.IgnoreQueryFilters().FirstOrDefaultAsync(u => u.Id == userId, ct);
        if (user is null)
            return Result.Failure<UserDto>(Error.NotFound("identity.user_not_found", "User not found."));

        var (roles, permissions) = await ResolveRolesAndPermissionsAsync(user, ct);
        return Result.Success(user.ToDto(roles, permissions));
    }

    private async Task<(IReadOnlyList<string> Roles, IReadOnlyList<string> Permissions)> ResolveRolesAndPermissionsAsync(
        ApplicationUser user,
        CancellationToken ct)
    {
        var roles = (await userManager.GetRolesAsync(user)).ToList();
        var permissions = await db.RolePermissions
            .Where(rp => roles.Contains(rp.Role.Name!))
            .Select(rp => rp.Permission.Code)
            .Distinct()
            .ToListAsync(ct);

        return (roles, permissions);
    }
}

public sealed class UserService(
    UserManager<ApplicationUser> userManager,
    IdentityDbContext db,
    ICurrentUserService currentUser) : IUserService
{
    public async Task<Result<IReadOnlyList<UserDto>>> GetUsersAsync(Guid? scopeTenantId, CancellationToken ct = default)
    {
        if (!currentUser.IsAuthenticated)
            return Result.Failure<IReadOnlyList<UserDto>>(Error.Unauthorized("auth.unauthorized", "Authentication required."));

        if (!currentUser.IsSuperAdmin && !currentUser.TenantId.HasValue)
            return Result.Failure<IReadOnlyList<UserDto>>(Error.Forbidden("identity.tenant_required", "Missing server-side tenant scope."));

        var effectiveTenantScope = currentUser.IsSuperAdmin ? scopeTenantId : currentUser.TenantId;

        var query = db.Users.AsNoTracking();
        if (effectiveTenantScope.HasValue)
        {
            query = query.Where(u => u.TenantId == effectiveTenantScope.Value);
        }

        var users = await query.OrderBy(u => u.FullName).ToListAsync(ct);
        var result = new List<UserDto>(users.Count);

        foreach (var user in users)
        {
            var roles = (await userManager.GetRolesAsync(user)).ToList();
            var perms = await db.RolePermissions
                .Where(rp => roles.Contains(rp.Role.Name!))
                .Select(rp => rp.Permission.Code)
                .Distinct()
                .ToListAsync(ct);
            result.Add(user.ToDto(roles, perms));
        }

        return Result.Success<IReadOnlyList<UserDto>>(result);
    }

    public async Task<Result<UserDto>> GetUserByIdAsync(Guid userId, CancellationToken ct = default)
    {
        if (!currentUser.IsAuthenticated)
            return Result.Failure<UserDto>(Error.Unauthorized("auth.unauthorized", "Authentication required."));

        var user = await db.Users.IgnoreQueryFilters().FirstOrDefaultAsync(u => u.Id == userId, ct);
        if (user is null)
            return Result.Failure<UserDto>(Error.NotFound("identity.user_not_found", "User not found."));

        if (!currentUser.IsSuperAdmin && (!currentUser.TenantId.HasValue || user.TenantId != currentUser.TenantId))
            return Result.Failure<UserDto>(Error.Forbidden("identity.cross_tenant_forbidden", "Cannot access user outside your tenant."));

        var roles = (await userManager.GetRolesAsync(user)).ToList();
        var perms = await db.RolePermissions
            .Where(rp => roles.Contains(rp.Role.Name!))
            .Select(rp => rp.Permission.Code)
            .Distinct()
            .ToListAsync(ct);

        return Result.Success(user.ToDto(roles, perms));
    }

    public async Task<Result<UserDto>> CreateUserAsync(CreateUserRequest request, CancellationToken ct = default)
    {
        // Allows internal provisioning when unauthenticated HTTP context is not present only if explicit internal path calls ProvisionInternalAdminAsync;
        // regular CreateUserAsync requires an authenticated caller.
        if (!currentUser.IsAuthenticated)
            return Result.Failure<UserDto>(Error.Unauthorized("auth.unauthorized", "Authentication required."));

        Guid? effectiveTenantId = request.TenantId;
        var effectiveTenantType = request.TenantType;

        if (!currentUser.IsSuperAdmin)
        {
            if (!currentUser.TenantId.HasValue)
                return Result.Failure<UserDto>(Error.Forbidden("identity.tenant_required", "Missing server-side tenant context."));

            if (request.TenantType == TenantType.Platform ||
                request.Roles.Any(r => string.Equals(r, RoleNames.SuperAdmin, StringComparison.OrdinalIgnoreCase)))
            {
                return Result.Failure<UserDto>(Error.Forbidden("identity.privilege_escalation_denied", "Tenant administrators cannot create Platform or SuperAdmin users."));
            }

            effectiveTenantId = currentUser.TenantId.Value;
        }

        return await CreateUserCoreAsync(request with { TenantId = effectiveTenantId, TenantType = effectiveTenantType }, ct);
    }

    public async Task<Result<UserDto>> ProvisionTenantAdminInternalAsync(CreateUserRequest request, CancellationToken ct = default)
    {
        if (!request.TenantId.HasValue || request.TenantType == TenantType.Platform)
            return Result.Failure<UserDto>(Error.Validation("identity.invalid_tenant_admin", "Provisioned tenant admin must specify a TenantId and Pharmacy/Pharmaceutical type."));

        return await CreateUserCoreAsync(request, ct);
    }

    private async Task<Result<UserDto>> CreateUserCoreAsync(CreateUserRequest request, CancellationToken ct)
    {
        var normalizedEmail = request.Email.Trim().ToLowerInvariant();
        var existing = await db.Users.IgnoreQueryFilters()
            .FirstOrDefaultAsync(u => u.NormalizedEmail == normalizedEmail.ToUpperInvariant(), ct);

        if (existing is not null)
            return Result.Failure<UserDto>(Error.Conflict("identity.email_exists", "A user with this email already exists."));

        var user = new ApplicationUser
        {
            UserName = normalizedEmail,
            Email = normalizedEmail,
            EmailConfirmed = true,
            FullName = request.FullName.Trim(),
            TenantId = request.TenantId,
            TenantType = request.TenantType,
            IsActive = true,
            MustChangePassword = request.MustChangePassword
        };

        var createResult = await userManager.CreateAsync(user, request.Password);
        if (!createResult.Succeeded)
        {
            var msg = string.Join("; ", createResult.Errors.Select(e => e.Description));
            return Result.Failure<UserDto>(Error.Validation("identity.create_user_failed", msg));
        }

        if (request.Roles.Count > 0)
        {
            var roleResult = await userManager.AddToRolesAsync(user, request.Roles);
            if (!roleResult.Succeeded)
            {
                var msg = string.Join("; ", roleResult.Errors.Select(e => e.Description));
                return Result.Failure<UserDto>(Error.Validation("identity.assign_roles_failed", msg));
            }
        }

        var roles = (await userManager.GetRolesAsync(user)).ToList();
        var perms = await db.RolePermissions
            .Where(rp => roles.Contains(rp.Role.Name!))
            .Select(rp => rp.Permission.Code)
            .Distinct()
            .ToListAsync(ct);

        return Result.Success(user.ToDto(roles, perms));
    }

    public async Task<Result<UserDto>> UpdateUserAsync(Guid userId, UpdateUserRequest request, CancellationToken ct = default)
    {
        if (!currentUser.IsAuthenticated)
            return Result.Failure<UserDto>(Error.Unauthorized("auth.unauthorized", "Authentication required."));

        var user = await db.Users.IgnoreQueryFilters().FirstOrDefaultAsync(u => u.Id == userId, ct);
        if (user is null)
            return Result.Failure<UserDto>(Error.NotFound("identity.user_not_found", "User not found."));

        if (!currentUser.IsSuperAdmin && (!currentUser.TenantId.HasValue || user.TenantId != currentUser.TenantId))
            return Result.Failure<UserDto>(Error.Forbidden("identity.cross_tenant_forbidden", "Cannot modify a user outside your tenant."));

        user.FullName = request.FullName.Trim();
        user.IsActive = request.IsActive;
        await userManager.UpdateAsync(user);

        return await GetUserByIdAsync(user.Id, ct);
    }

    public async Task<Result> SetActiveStateAsync(Guid userId, bool isActive, CancellationToken ct = default)
    {
        if (!currentUser.IsAuthenticated)
            return Result.Failure(Error.Unauthorized("auth.unauthorized", "Authentication required."));

        var user = await db.Users.IgnoreQueryFilters().FirstOrDefaultAsync(u => u.Id == userId, ct);
        if (user is null)
            return Result.Failure(Error.NotFound("identity.user_not_found", "User not found."));

        if (!currentUser.IsSuperAdmin && (!currentUser.TenantId.HasValue || user.TenantId != currentUser.TenantId))
            return Result.Failure(Error.Forbidden("identity.cross_tenant_forbidden", "Cannot modify a user outside your tenant."));

        user.IsActive = isActive;
        await userManager.UpdateAsync(user);
        return Result.Success();
    }

    public async Task<Result> AssignRoleAsync(Guid userId, string roleName, CancellationToken ct = default)
    {
        if (!currentUser.IsAuthenticated)
            return Result.Failure(Error.Unauthorized("auth.unauthorized", "Authentication required."));

        if (!currentUser.IsSuperAdmin && string.Equals(roleName, RoleNames.SuperAdmin, StringComparison.OrdinalIgnoreCase))
            return Result.Failure(Error.Forbidden("identity.privilege_escalation_denied", "Cannot assign SuperAdmin role."));

        var user = await db.Users.IgnoreQueryFilters().FirstOrDefaultAsync(u => u.Id == userId, ct);
        if (user is null)
            return Result.Failure(Error.NotFound("identity.user_not_found", "User not found."));

        if (!currentUser.IsSuperAdmin && (!currentUser.TenantId.HasValue || user.TenantId != currentUser.TenantId))
            return Result.Failure(Error.Forbidden("identity.cross_tenant_forbidden", "Cannot assign roles outside your tenant."));

        if (await userManager.IsInRoleAsync(user, roleName))
            return Result.Success();

        var res = await userManager.AddToRoleAsync(user, roleName);
        return res.Succeeded
            ? Result.Success()
            : Result.Failure(Error.Validation("identity.assign_role_failed", string.Join("; ", res.Errors.Select(e => e.Description))));
    }
}

public sealed class RoleService(
    RoleManager<ApplicationRole> roleManager,
    IdentityDbContext db,
    ICurrentUserService currentUser) : IRoleService
{
    public async Task<Result<IReadOnlyList<RoleDto>>> GetRolesAsync(CancellationToken ct = default)
    {
        if (!currentUser.IsAuthenticated)
            return Result.Failure<IReadOnlyList<RoleDto>>(Error.Unauthorized("auth.unauthorized", "Authentication required."));

        var roles = await roleManager.Roles
            .Include(r => r.RolePermissions)
            .ThenInclude(rp => rp.Permission)
            .Where(r => currentUser.IsSuperAdmin || r.IsSystemRole || (currentUser.TenantId.HasValue && r.TenantId == currentUser.TenantId))
            .OrderBy(r => r.Name)
            .ToListAsync(ct);

        var dtos = roles.Select(r => new RoleDto(
            r.Id,
            r.Name ?? string.Empty,
            r.Description,
            r.IsSystemRole,
            r.TenantId,
            r.RolePermissions.Select(rp => rp.Permission.Code).ToList())).ToList();

        return Result.Success<IReadOnlyList<RoleDto>>(dtos);
    }

    public async Task<Result<RoleDto>> CreateRoleAsync(CreateRoleRequest request, CancellationToken ct = default)
    {
        if (!currentUser.IsAuthenticated)
            return Result.Failure<RoleDto>(Error.Unauthorized("auth.unauthorized", "Authentication required."));

        var effectiveTenantId = currentUser.IsSuperAdmin ? request.TenantId : currentUser.TenantId;
        if (!currentUser.IsSuperAdmin && !effectiveTenantId.HasValue)
            return Result.Failure<RoleDto>(Error.Forbidden("identity.tenant_required", "Missing tenant scope."));

        var role = new ApplicationRole
        {
            Name = request.Name.Trim(),
            Description = request.Description.Trim(),
            TenantId = effectiveTenantId,
            IsSystemRole = false
        };

        var res = await roleManager.CreateAsync(role);
        if (!res.Succeeded)
            return Result.Failure<RoleDto>(Error.Validation("identity.create_role_failed", string.Join("; ", res.Errors.Select(e => e.Description))));

        return Result.Success(new RoleDto(role.Id, role.Name!, role.Description, role.IsSystemRole, role.TenantId, []));
    }

    public async Task<Result<RoleDto>> UpdateRoleAsync(Guid roleId, UpdateRoleRequest request, CancellationToken ct = default)
    {
        var role = await db.Roles.IgnoreQueryFilters().FirstOrDefaultAsync(r => r.Id == roleId, ct);
        if (role is null)
            return Result.Failure<RoleDto>(Error.NotFound("identity.role_not_found", "Role not found."));

        if (!currentUser.IsSuperAdmin && (role.IsSystemRole || !currentUser.TenantId.HasValue || role.TenantId != currentUser.TenantId))
            return Result.Failure<RoleDto>(Error.Forbidden("identity.cross_tenant_forbidden", "Cannot modify system or cross-tenant roles."));

        role.Name = request.Name.Trim();
        role.Description = request.Description.Trim();
        await roleManager.UpdateAsync(role);

        var perms = await db.RolePermissions
            .Where(rp => rp.RoleId == role.Id)
            .Select(rp => rp.Permission.Code)
            .ToListAsync(ct);

        return Result.Success(new RoleDto(role.Id, role.Name!, role.Description, role.IsSystemRole, role.TenantId, perms));
    }

    public async Task<Result> DeleteRoleAsync(Guid roleId, CancellationToken ct = default)
    {
        var role = await db.Roles.IgnoreQueryFilters().FirstOrDefaultAsync(r => r.Id == roleId, ct);
        if (role is null)
            return Result.Failure(Error.NotFound("identity.role_not_found", "Role not found."));
        if (role.IsSystemRole)
            return Result.Failure(Error.Forbidden("identity.system_role_protected", "System roles cannot be deleted."));
        if (!currentUser.IsSuperAdmin && (!currentUser.TenantId.HasValue || role.TenantId != currentUser.TenantId))
            return Result.Failure(Error.Forbidden("identity.cross_tenant_forbidden", "Cannot delete cross-tenant roles."));

        await roleManager.DeleteAsync(role);
        return Result.Success();
    }

    public async Task<Result<RoleDto>> AssignPermissionsAsync(
        Guid roleId,
        AssignPermissionsRequest request,
        CancellationToken ct = default)
    {
        var role = await db.Roles.IgnoreQueryFilters().FirstOrDefaultAsync(r => r.Id == roleId, ct);
        if (role is null)
            return Result.Failure<RoleDto>(Error.NotFound("identity.role_not_found", "Role not found."));

        if (!currentUser.IsSuperAdmin && (role.IsSystemRole || !currentUser.TenantId.HasValue || role.TenantId != currentUser.TenantId))
            return Result.Failure<RoleDto>(Error.Forbidden("identity.cross_tenant_forbidden", "Cannot alter permissions for system or cross-tenant roles."));

        var allowedCodes = currentUser.IsSuperAdmin
            ? request.PermissionCodes
            : request.PermissionCodes.Where(c => !Permissions.SuperAdminPermissions.Contains(c) || Permissions.PharmacyAdminPermissions.Contains(c)).ToList();

        var permissions = await db.Permissions
            .Where(p => allowedCodes.Contains(p.Code))
            .ToListAsync(ct);

        var existing = await db.RolePermissions.Where(rp => rp.RoleId == roleId).ToListAsync(ct);
        db.RolePermissions.RemoveRange(existing);

        foreach (var perm in permissions)
        {
            db.RolePermissions.Add(new RolePermission { RoleId = roleId, PermissionId = perm.Id });
        }

        await db.SaveChangesAsync(ct);
        return Result.Success(new RoleDto(
            role.Id,
            role.Name ?? string.Empty,
            role.Description,
            role.IsSystemRole,
            role.TenantId,
            permissions.Select(p => p.Code).ToList()));
    }
}

public sealed class PermissionService(IdentityDbContext db) : IPermissionService
{
    public async Task<IReadOnlyList<PermissionDto>> GetAllPermissionsAsync(CancellationToken ct = default) =>
        await db.Permissions
            .AsNoTracking()
            .OrderBy(p => p.Module)
            .ThenBy(p => p.Code)
            .Select(p => new PermissionDto(p.Id, p.Code, p.Module, p.Description))
            .ToListAsync(ct);
}

public sealed class SessionService(IdentityDbContext db) : ISessionService
{
    public async Task<IReadOnlyList<SessionDto>> GetUserSessionsAsync(Guid userId, CancellationToken ct = default) =>
        await db.UserSessions
            .IgnoreQueryFilters()
            .AsNoTracking()
            .Where(s => s.UserId == userId)
            .OrderByDescending(s => s.LastActivityAtUtc)
            .Select(s => new SessionDto(s.Id, s.UserId, s.TenantId, s.IpAddress, s.UserAgent, s.StartedAtUtc, s.LastActivityAtUtc, s.IsRevoked))
            .ToListAsync(ct);

    public async Task<Result> RevokeSessionAsync(Guid userId, Guid sessionId, CancellationToken ct = default)
    {
        var session = await db.UserSessions
            .IgnoreQueryFilters()
            .FirstOrDefaultAsync(s => s.Id == sessionId && s.UserId == userId, ct);

        if (session is null)
            return Result.Failure(Error.NotFound("identity.session_not_found", "Session not found."));

        session.IsRevoked = true;
        session.EndedAtUtc = DateTime.UtcNow;

        var sessionTokens = await db.RefreshTokens
            .Where(rt => rt.SessionId == sessionId && rt.RevokedAtUtc == null)
            .ToListAsync(ct);

        foreach (var token in sessionTokens)
        {
            token.RevokedAtUtc = DateTime.UtcNow;
            token.RevokedReason = "Session revoked by user";
        }

        await db.SaveChangesAsync(ct);
        return Result.Success();
    }
}
