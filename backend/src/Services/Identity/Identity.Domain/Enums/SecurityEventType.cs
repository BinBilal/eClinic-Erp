namespace eClinic.Identity.Domain.Enums;

public enum SecurityEventType
{
    LoginSucceeded = 1,
    LoginFailed = 2,
    Logout = 3,
    RefreshTokenRotated = 4,
    RefreshTokenReuseDetected = 5,
    TokenRevoked = 6,
    PasswordChanged = 7,
    PasswordReset = 8,
    FirstLoginPasswordCompleted = 9,
    AccountActivated = 10,
    AccountDeactivated = 11,
    CrossTenantAccessBlocked = 12
}
