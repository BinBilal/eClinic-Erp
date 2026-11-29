using eClinic.Identity.Application.Abstractions;
using eClinic.Identity.Contracts.Requests;
using eClinic.Identity.Domain.Entities;
using eClinic.Identity.Domain.Enums;
using eClinic.Identity.Infrastructure.Persistence;
using eClinic.SharedKernel.Results;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;

namespace eClinic.Identity.Infrastructure.Security;

public sealed class PasswordService(
    UserManager<ApplicationUser> userManager,
    IdentityDbContext db,
    ICurrentUserService currentUser,
    IIdentityAuditPublisher auditPublisher) : IPasswordService
{
    public async Task<Result> ChangePasswordAsync(
        Guid userId,
        ChangePasswordRequest request,
        CancellationToken ct = default)
    {
        var user = await db.Users.IgnoreQueryFilters().FirstOrDefaultAsync(u => u.Id == userId, ct);
        if (user is null)
            return Result.Failure(Error.NotFound("identity.user_not_found", "User account not found."));

        var result = await userManager.ChangePasswordAsync(user, request.CurrentPassword, request.NewPassword);
        if (!result.Succeeded)
        {
            var msg = string.Join("; ", result.Errors.Select(e => e.Description));
            return Result.Failure(Error.Validation("identity.password_change_failed", msg));
        }

        user.PasswordChangedAtUtc = DateTime.UtcNow;
        user.MustChangePassword = false;
        await userManager.UpdateAsync(user);

        await auditPublisher.RecordSecurityEventAsync(
            user.Id,
            user.TenantId,
            SecurityEventType.PasswordChanged,
            "User updated account password.",
            "internal",
            ct);

        return Result.Success();
    }

    public async Task<Result> CompleteFirstLoginPasswordChangeAsync(
        Guid userId,
        CompleteFirstLoginRequest request,
        CancellationToken ct = default)
    {
        var user = await db.Users.IgnoreQueryFilters().FirstOrDefaultAsync(u => u.Id == userId, ct);
        if (user is null)
            return Result.Failure(Error.NotFound("identity.user_not_found", "User account not found."));

        var result = await userManager.ChangePasswordAsync(user, request.CurrentPassword, request.NewPassword);
        if (!result.Succeeded)
        {
            var msg = string.Join("; ", result.Errors.Select(e => e.Description));
            return Result.Failure(Error.Validation("identity.first_login_password_failed", msg));
        }

        user.MustChangePassword = false;
        user.PasswordChangedAtUtc = DateTime.UtcNow;
        await userManager.UpdateAsync(user);

        await auditPublisher.RecordSecurityEventAsync(
            user.Id,
            user.TenantId,
            SecurityEventType.FirstLoginPasswordCompleted,
            "User completed forced first-login password change.",
            "internal",
            ct);

        return Result.Success();
    }

    public async Task<Result> ResetPasswordAsync(ResetPasswordRequest request, CancellationToken ct = default)
    {
        if (!currentUser.IsAuthenticated)
            return Result.Failure(Error.Unauthorized("auth.unauthorized", "Authentication required."));

        var user = await db.Users.IgnoreQueryFilters().FirstOrDefaultAsync(u => u.Id == request.UserId, ct);
        if (user is null)
            return Result.Failure(Error.NotFound("identity.user_not_found", "User account not found."));

        if (!currentUser.IsSuperAdmin && (!currentUser.TenantId.HasValue || user.TenantId != currentUser.TenantId))
            return Result.Failure(Error.Forbidden("identity.cross_tenant_forbidden", "Cannot reset password for a user outside your tenant."));

        var resetToken = await userManager.GeneratePasswordResetTokenAsync(user);
        var result = await userManager.ResetPasswordAsync(user, resetToken, request.NewTemporaryPassword);
        if (!result.Succeeded)
        {
            var msg = string.Join("; ", result.Errors.Select(e => e.Description));
            return Result.Failure(Error.Validation("identity.password_reset_failed", msg));
        }

        user.MustChangePassword = request.ForceChangeOnNextLogin;
        user.PasswordChangedAtUtc = DateTime.UtcNow;
        await userManager.UpdateAsync(user);

        await auditPublisher.RecordSecurityEventAsync(
            user.Id,
            user.TenantId,
            SecurityEventType.PasswordReset,
            "Administrator reset user password.",
            "internal",
            ct);

        return Result.Success();
    }

    public async Task<Result> ForcePasswordChangeAsync(Guid userId, CancellationToken ct = default)
    {
        if (!currentUser.IsAuthenticated)
            return Result.Failure(Error.Unauthorized("auth.unauthorized", "Authentication required."));

        var user = await db.Users.IgnoreQueryFilters().FirstOrDefaultAsync(u => u.Id == userId, ct);
        if (user is null)
            return Result.Failure(Error.NotFound("identity.user_not_found", "User account not found."));

        if (!currentUser.IsSuperAdmin && (!currentUser.TenantId.HasValue || user.TenantId != currentUser.TenantId))
            return Result.Failure(Error.Forbidden("identity.cross_tenant_forbidden", "Cannot modify users outside your tenant."));

        user.MustChangePassword = true;
        await userManager.UpdateAsync(user);
        return Result.Success();
    }
}
