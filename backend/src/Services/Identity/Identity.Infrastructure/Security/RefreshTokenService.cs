using System.Security.Cryptography;
using eClinic.Identity.Application.Abstractions;
using eClinic.Identity.Domain.Entities;
using eClinic.Identity.Domain.Enums;
using eClinic.Identity.Infrastructure.Persistence;
using eClinic.SharedKernel.Results;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;

namespace eClinic.Identity.Infrastructure.Security;

public sealed class RefreshTokenService(
    IdentityDbContext db,
    IConfiguration configuration,
    IIdentityAuditPublisher auditPublisher) : IRefreshTokenService
{
    public GeneratedRefreshToken CreateRefreshToken(string ipAddress, string deviceInfo)
    {
        var rawBytes = RandomNumberGenerator.GetBytes(64);
        var plainText = Convert.ToBase64String(rawBytes);
        var hash = TokenHasher.ComputeSha256(plainText);
        var days = int.TryParse(configuration["Jwt:RefreshTokenDays"], out var d) ? d : 14;

        return new GeneratedRefreshToken(plainText, hash, DateTime.UtcNow.AddDays(days));
    }

    public async Task<Result<(ApplicationUser User, RefreshToken NewToken, string PlainNewToken)>> RotateRefreshTokenAsync(
        string plainRefreshToken,
        string ipAddress,
        CancellationToken ct = default)
    {
        if (string.IsNullOrWhiteSpace(plainRefreshToken))
        {
            return Result.Failure<(ApplicationUser, RefreshToken, string)>(
                Error.Unauthorized("auth.refresh_missing", "Refresh token is required."));
        }

        var incomingHash = TokenHasher.ComputeSha256(plainRefreshToken);
        var existing = await db.RefreshTokens
            .IgnoreQueryFilters()
            .Include(rt => rt.User)
            .FirstOrDefaultAsync(rt => rt.TokenHash == incomingHash, ct);

        if (existing is null)
        {
            return Result.Failure<(ApplicationUser, RefreshToken, string)>(
                Error.Unauthorized("auth.refresh_invalid", "Refresh token is invalid."));
        }

        // Reuse detection: if an already-revoked token is replayed, revoke all active tokens in this user's family.
        if (existing.IsRevoked)
        {
            var activeUserTokens = await db.RefreshTokens
                .Where(rt => rt.UserId == existing.UserId && rt.RevokedAtUtc == null)
                .ToListAsync(ct);

            foreach (var token in activeUserTokens)
            {
                token.RevokedAtUtc = DateTime.UtcNow;
                token.RevokedReason = "Revoked due to suspected refresh token reuse.";
            }

            await auditPublisher.RecordSecurityEventAsync(
                existing.UserId,
                existing.User.TenantId,
                SecurityEventType.RefreshTokenReuseDetected,
                "Revoked all active user refresh tokens after replay of a rotated token.",
                ipAddress,
                ct);

            await db.SaveChangesAsync(ct);

            return Result.Failure<(ApplicationUser, RefreshToken, string)>(
                Error.Unauthorized("auth.refresh_reused", "Refresh token has already been rotated or revoked."));
        }

        if (existing.IsExpired)
        {
            return Result.Failure<(ApplicationUser, RefreshToken, string)>(
                Error.Unauthorized("auth.refresh_expired", "Refresh token has expired."));
        }

        if (!existing.User.IsActive)
        {
            return Result.Failure<(ApplicationUser, RefreshToken, string)>(
                Error.Forbidden("auth.user_inactive", "User account is deactivated."));
        }

        // Verify associated session has not been revoked
        var session = await db.UserSessions
            .IgnoreQueryFilters()
            .FirstOrDefaultAsync(s => s.Id == existing.SessionId, ct);

        if (session is { IsRevoked: true })
        {
            existing.RevokedAtUtc = DateTime.UtcNow;
            existing.RevokedReason = "Session already revoked.";
            await db.SaveChangesAsync(ct);
            return Result.Failure<(ApplicationUser, RefreshToken, string)>(
                Error.Unauthorized("auth.session_revoked", "Session has been revoked."));
        }

        if (session is not null)
        {
            session.LastActivityAtUtc = DateTime.UtcNow;
        }

        var nextGenerated = CreateRefreshToken(ipAddress, existing.DeviceInfo);
        existing.RevokedAtUtc = DateTime.UtcNow;
        existing.RevokedReason = "Rotated on refresh";
        existing.ReplacedByTokenHash = nextGenerated.TokenHash;

        var newEntity = new RefreshToken
        {
            UserId = existing.UserId,
            SessionId = existing.SessionId,
            TokenHash = nextGenerated.TokenHash,
            ExpiresAtUtc = nextGenerated.ExpiresAtUtc,
            CreatedByIp = ipAddress,
            DeviceInfo = existing.DeviceInfo
        };

        db.RefreshTokens.Add(newEntity);
        await auditPublisher.RecordSecurityEventAsync(
            existing.UserId,
            existing.User.TenantId,
            SecurityEventType.RefreshTokenRotated,
            "Refresh token rotated.",
            ipAddress,
            ct);

        await db.SaveChangesAsync(ct);

        return Result.Success((existing.User, newEntity, nextGenerated.PlainTextToken));
    }

    public async Task<Result> RevokeRefreshTokenAsync(
        string plainRefreshToken,
        string reason,
        string ipAddress,
        CancellationToken ct = default)
    {
        if (string.IsNullOrWhiteSpace(plainRefreshToken))
            return Result.Failure(Error.Validation("auth.refresh_missing", "Refresh token is required."));

        var hash = TokenHasher.ComputeSha256(plainRefreshToken);
        var existing = await db.RefreshTokens
            .IgnoreQueryFilters()
            .Include(rt => rt.User)
            .FirstOrDefaultAsync(rt => rt.TokenHash == hash, ct);

        if (existing is null)
            return Result.Failure(Error.NotFound("auth.refresh_not_found", "Refresh token not found."));

        if (!existing.IsRevoked)
        {
            existing.RevokedAtUtc = DateTime.UtcNow;
            existing.RevokedReason = reason;

            await auditPublisher.RecordSecurityEventAsync(
                existing.UserId,
                existing.User.TenantId,
                SecurityEventType.TokenRevoked,
                $"Refresh token revoked: {reason}",
                ipAddress,
                ct);

            await db.SaveChangesAsync(ct);
        }

        return Result.Success();
    }
}
