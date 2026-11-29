namespace eClinic.SharedKernel.Tenancy;

public interface ITenantContext
{
    Guid? TenantId { get; }
    string TenantType { get; }
    bool IsSuperAdmin { get; }
    bool IsAuthenticated { get; }
    bool HasTenant { get; }
    Guid EnsureTenantId();
}

public interface ICurrentUser
{
    Guid? UserId { get; }
    string? Email { get; }
    IReadOnlyCollection<string> Roles { get; }
    IReadOnlyCollection<string> Permissions { get; }
    bool IsAuthenticated { get; }
    bool HasPermission(string permission);
}

public interface IDateTimeProvider
{
    DateTime UtcNow { get; }
}

public sealed class SystemDateTimeProvider : IDateTimeProvider
{
    public DateTime UtcNow => DateTime.UtcNow;
}

/// <summary>
/// Explicit scoped tenant context for background workers or unit tests executing on behalf of a single verified tenant.
/// Never grants cross-tenant or wildcard read access.
/// </summary>
public sealed class ScopedTenantContext(Guid tenantId, string tenantType) : ITenantContext
{
    public Guid? TenantId { get; } = tenantId == Guid.Empty
        ? throw new ArgumentException("TenantId cannot be empty.", nameof(tenantId))
        : tenantId;

    public string TenantType { get; } = tenantType;
    public bool IsSuperAdmin => false;
    public bool IsAuthenticated => true;
    public bool HasTenant => true;

    public Guid EnsureTenantId() => TenantId!.Value;
}
