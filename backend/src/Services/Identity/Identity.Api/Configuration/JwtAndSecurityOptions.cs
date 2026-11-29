namespace eClinic.Identity.Api.Configuration;

public sealed class JwtOptions
{
    public const string SectionName = "Jwt";
    public string Issuer { get; set; } = "https://identity.eclinic.miahict.so";
    public string Audience { get; set; } = "eclinic-erp-clients";
    public string SigningKey { get; set; } = string.Empty;
    public int AccessTokenMinutes { get; set; } = 15;
    public int RefreshTokenDays { get; set; } = 14;
}

public sealed class SecurityOptions
{
    public const string SectionName = "Security";
    public int MaxFailedAccessAttempts { get; set; } = 5;
    public int LockoutMinutes { get; set; } = 15;
    public bool RequireFirstLoginPasswordChange { get; set; } = true;
}
