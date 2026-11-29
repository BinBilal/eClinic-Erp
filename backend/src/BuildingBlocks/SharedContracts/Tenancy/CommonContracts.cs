namespace eClinic.SharedContracts.Tenancy;

public enum TenantType
{
    Platform = 0,
    Pharmacy = 1,
    Pharmaceutical = 2
}

public enum TenantStatus
{
    PendingSetup = 0,
    Active = 1,
    Suspended = 2,
    Deactivated = 3
}

public sealed record ApiResponse<T>(bool Success, T? Data, string? Message = null);

public sealed record PagedResponse<T>(
    IReadOnlyList<T> Items,
    int Page,
    int PageSize,
    int TotalCount)
{
    public int TotalPages => PageSize <= 0 ? 0 : (int)Math.Ceiling(TotalCount / (double)PageSize);
}
