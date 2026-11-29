using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Text;
using eClinic.Identity.Application.Abstractions;
using eClinic.Identity.Domain.Entities;
using eClinic.ServiceDefaults;
using eClinic.SharedContracts.Authorization;
using Microsoft.Extensions.Configuration;
using Microsoft.IdentityModel.Tokens;

namespace eClinic.Identity.Infrastructure.Security;

public sealed class JwtTokenService(IConfiguration configuration) : IJwtTokenService
{
    public GeneratedJwtToken GenerateAccessToken(
        ApplicationUser user,
        IReadOnlyList<string> roles,
        IReadOnlyList<string> permissions)
    {
        var issuer = configuration["Jwt:Issuer"] ?? "https://identity.eclinic.miahict.so";
        var audience = configuration["Jwt:Audience"] ?? "eclinic-erp-clients";
        var signingKey = ServiceDefaultsExtensions.ResolveJwtSigningKey(configuration);
        var accessMinutes = int.TryParse(configuration["Jwt:AccessTokenMinutes"], out var mins) ? mins : 15;

        var tokenId = Guid.NewGuid().ToString("N");
        var expiresAtUtc = DateTime.UtcNow.AddMinutes(accessMinutes);

        var claims = new List<Claim>
        {
            new(JwtRegisteredClaimNames.Sub, user.Id.ToString()),
            new(ClaimTypes.NameIdentifier, user.Id.ToString()),
            new(JwtRegisteredClaimNames.Email, user.Email ?? string.Empty),
            new(JwtRegisteredClaimNames.Jti, tokenId),
            new("full_name", user.FullName),
            new("tenant_type", user.TenantType.ToString()),
            new("must_change_password", user.MustChangePassword ? "true" : "false")
        };

        if (user.TenantId.HasValue)
        {
            claims.Add(new Claim("tenant_id", user.TenantId.Value.ToString()));
        }

        foreach (var role in roles)
        {
            claims.Add(new Claim(ClaimTypes.Role, role));
        }

        foreach (var permission in permissions.Distinct(StringComparer.Ordinal))
        {
            claims.Add(new Claim(Permissions.ClaimType, permission));
        }

        var key = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(signingKey));
        var credentials = new SigningCredentials(key, SecurityAlgorithms.HmacSha256);

        var jwt = new JwtSecurityToken(
            issuer: issuer,
            audience: audience,
            claims: claims,
            notBefore: DateTime.UtcNow,
            expires: expiresAtUtc,
            signingCredentials: credentials);

        var serialized = new JwtSecurityTokenHandler().WriteToken(jwt);
        return new GeneratedJwtToken(serialized, expiresAtUtc, tokenId);
    }
}
