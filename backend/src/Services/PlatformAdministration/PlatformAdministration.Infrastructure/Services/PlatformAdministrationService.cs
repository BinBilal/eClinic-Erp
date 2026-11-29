using System.Net.Http.Json;
using System.Security.Cryptography;
using eClinic.PlatformAdministration.Application;
using eClinic.PlatformAdministration.Contracts;
using eClinic.PlatformAdministration.Domain.Entities;
using eClinic.PlatformAdministration.Infrastructure.Persistence;
using eClinic.ServiceDefaults;
using eClinic.SharedContracts.Authorization;
using eClinic.SharedContracts.Events;
using eClinic.SharedContracts.Tenancy;
using eClinic.SharedKernel.Results;
using eClinic.SharedKernel.Tenancy;
using Microsoft.EntityFrameworkCore;

namespace eClinic.PlatformAdministration.Infrastructure.Services;

public sealed class HttpTenantProvisioningClient(HttpClient httpClient) : ITenantProvisioningClient
{
    private sealed record CreateTenantPayload(
        string BusinessName,
        TenantType BusinessType,
        string OwnerName,
        string ContactEmail,
        string ContactPhone,
        string City,
        string Address,
        string RegistrationNumber,
        string LicenseNumber);

    private sealed record TenantDtoResponse(Guid Id, string Code, TenantType BusinessType, TenantStatus Status);
    private sealed record AddMemberPayload(Guid UserId, string Email, string RoleName, bool IsPrimaryAdmin);

    public async Task<Result<(Guid TenantId, string TenantCode)>> CreateTenantAsync(
        string businessName,
        TenantType businessType,
        string ownerName,
        string contactEmail,
        string contactPhone,
        string city,
        string address,
        string registrationNumber,
        string licenseNumber,
        CancellationToken ct = default)
    {
        using var resp = await httpClient.PostAsJsonAsync(
            "/api/tenants/internal/provision",
            new CreateTenantPayload(businessName, businessType, ownerName, contactEmail, contactPhone, city, address, registrationNumber, licenseNumber),
            ct);

        if (!resp.IsSuccessStatusCode)
        {
            return Result.Failure<(Guid, string)>(Error.Failure("platform.tenant_provision_failed", $"TenantManagement returned {(int)resp.StatusCode}."));
        }

        var envelope = await resp.Content.ReadFromJsonAsync<ApiResponse<TenantDtoResponse>>(ct);
        if (envelope?.Data is null)
        {
            return Result.Failure<(Guid, string)>(Error.Failure("platform.tenant_provision_empty", "Empty tenant provisioning response."));
        }

        return Result.Success((envelope.Data.Id, envelope.Data.Code));
    }

    public async Task<Result> RegisterMembershipAsync(
        Guid tenantId,
        Guid userId,
        string email,
        string roleName,
        CancellationToken ct = default)
    {
        using var resp = await httpClient.PostAsJsonAsync(
            $"/api/tenants/internal/{tenantId}/memberships",
            new AddMemberPayload(userId, email, roleName, true),
            ct);

        return resp.IsSuccessStatusCode
            ? Result.Success()
            : Result.Failure(Error.Failure("platform.membership_failed", $"Tenant membership registration failed ({(int)resp.StatusCode})."));
    }

    public async Task<Result<(int ActivePharmacies, int ActivePharmaceuticals, int SuspendedTenants)>> GetTenantCountsAsync(
        CancellationToken ct = default)
    {
        try
        {
            using var resp = await httpClient.GetAsync("/api/tenants", ct);
            if (!resp.IsSuccessStatusCode)
                return Result.Success((0, 0, 0));

            var envelope = await resp.Content.ReadFromJsonAsync<ApiResponse<List<TenantDtoResponse>>>(ct);
            var list = envelope?.Data ?? [];
            return Result.Success((
                list.Count(t => t.BusinessType == TenantType.Pharmacy && t.Status == TenantStatus.Active),
                list.Count(t => t.BusinessType == TenantType.Pharmaceutical && t.Status == TenantStatus.Active),
                list.Count(t => t.Status == TenantStatus.Suspended)));
        }
        catch
        {
            return Result.Success((0, 0, 0));
        }
    }
}

public sealed class HttpIdentityProvisioningClient(HttpClient httpClient) : IIdentityProvisioningClient
{
    private sealed record CreateAdminPayload(
        string Email,
        string FullName,
        string Password,
        Guid? TenantId,
        TenantType TenantType,
        IReadOnlyList<string> Roles,
        bool MustChangePassword);

    private sealed record CreatedUserDto(Guid Id);

    public async Task<Result<Guid>> CreateTenantAdminAsync(
        string email,
        string fullName,
        string temporaryPassword,
        Guid tenantId,
        TenantType tenantType,
        string roleName,
        bool mustChangePassword,
        CancellationToken ct = default)
    {
        using var resp = await httpClient.PostAsJsonAsync(
            "/api/identity/internal/provision-admin",
            new CreateAdminPayload(email, fullName, temporaryPassword, tenantId, tenantType, [roleName], mustChangePassword),
            ct);

        if (!resp.IsSuccessStatusCode)
        {
            return Result.Failure<Guid>(Error.Failure("platform.identity_provision_failed", $"Identity admin provisioning returned {(int)resp.StatusCode}."));
        }

        var envelope = await resp.Content.ReadFromJsonAsync<ApiResponse<CreatedUserDto>>(ct);
        return envelope?.Data is null
            ? Result.Failure<Guid>(Error.Failure("platform.identity_provision_empty", "Empty Identity user response."))
            : Result.Success(envelope.Data.Id);
    }
}

public sealed class PlatformApplicationService(
    PlatformAdministrationDbContext db,
    ITenantProvisioningClient tenantClient,
    IIdentityProvisioningClient identityClient,
    IAuditEventClient auditClient,
    IInAppNotificationClient notificationClient,
    ICurrentUser? currentUser = null) : IPlatformApplicationService
{
    public async Task<Result<BusinessApplicationDto>> SubmitAsync(
        SubmitBusinessApplicationRequest request,
        CancellationToken ct = default)
    {
        var settings = await EnsureSettingsAsync(ct);
        if (!settings.AllowPublicApplications)
        {
            return Result.Failure<BusinessApplicationDto>(
                Error.Forbidden("platform.applications_closed", "Public applications are currently disabled."));
        }

        var prefix = request.BusinessType == TenantType.Pharmacy ? "APP-PHM" : "APP-PHL";
        var refNumber = $"{prefix}-{DateTime.UtcNow:yyyyMMdd}-{RandomNumberGenerator.GetInt32(1000, 9999)}";

        var entity = new BusinessApplication
        {
            ReferenceNumber = refNumber,
            BusinessName = request.BusinessName.Trim(),
            BusinessType = request.BusinessType,
            OwnerName = request.OwnerName.Trim(),
            Email = request.Email.Trim().ToLowerInvariant(),
            Phone = request.Phone.Trim(),
            City = request.City.Trim(),
            Address = request.Address.Trim(),
            RegistrationNumber = request.RegistrationNumber.Trim(),
            LicenseNumber = request.LicenseNumber.Trim(),
            Notes = request.Notes?.Trim() ?? string.Empty,
            Status = ApplicationReviewStatus.Submitted
        };

        db.BusinessApplications.Add(entity);
        await db.SaveChangesAsync(ct);

        await notificationClient.SendAsync(new CreateInternalNotificationCommand(
            null,
            null,
            "New Business Application Submitted",
            $"{entity.BusinessName} ({entity.BusinessType}) submitted application {entity.ReferenceNumber}.",
            "info"), ct);

        return Result.Success(Map(entity));
    }

    public async Task<Result<PublicApplicationStatusDto>> GetPublicStatusAsync(
        string referenceNumber,
        CancellationToken ct = default)
    {
        if (string.IsNullOrWhiteSpace(referenceNumber))
            return Result.Failure<PublicApplicationStatusDto>(Error.Validation("platform.reference_required", "Reference number is required."));

        var normalized = referenceNumber.Trim().ToUpperInvariant();
        var app = await db.BusinessApplications.AsNoTracking()
            .FirstOrDefaultAsync(x => x.ReferenceNumber.ToUpper() == normalized, ct);

        if (app is null)
            return Result.Failure<PublicApplicationStatusDto>(Error.NotFound("platform.application_not_found", "Application reference not found."));

        return Result.Success(new PublicApplicationStatusDto(
            app.ReferenceNumber,
            app.BusinessName,
            app.BusinessType,
            app.Status.ToString(),
            app.Status == ApplicationReviewStatus.Rejected ? app.RejectionReason : null,
            app.CreatedAtUtc,
            app.ReviewedAtUtc));
    }

    public async Task<Result<PagedResponse<BusinessApplicationDto>>> ListAsync(
        string? status,
        TenantType? businessType,
        string? search,
        int page,
        int pageSize,
        CancellationToken ct = default)
    {
        page = Math.Max(1, page);
        pageSize = Math.Clamp(pageSize, 1, 100);

        var query = db.BusinessApplications.AsNoTracking();

        if (!string.IsNullOrWhiteSpace(status) && Enum.TryParse<ApplicationReviewStatus>(status, true, out var parsedStatus))
        {
            query = query.Where(x => x.Status == parsedStatus);
        }

        if (businessType.HasValue)
        {
            query = query.Where(x => x.BusinessType == businessType.Value);
        }

        if (!string.IsNullOrWhiteSpace(search))
        {
            var term = search.Trim().ToLowerInvariant();
            query = query.Where(x =>
                x.BusinessName.ToLower().Contains(term) ||
                x.ReferenceNumber.ToLower().Contains(term) ||
                x.OwnerName.ToLower().Contains(term) ||
                x.Email.ToLower().Contains(term));
        }

        var total = await query.CountAsync(ct);
        var items = await query
            .OrderByDescending(x => x.CreatedAtUtc)
            .Skip((page - 1) * pageSize)
            .Take(pageSize)
            .ToListAsync(ct);

        return Result.Success(new PagedResponse<BusinessApplicationDto>(
            items.Select(Map).ToList(),
            total,
            page,
            pageSize));
    }

    public async Task<Result<BusinessApplicationDto>> GetByIdAsync(Guid id, CancellationToken ct = default)
    {
        var app = await db.BusinessApplications.AsNoTracking().FirstOrDefaultAsync(x => x.Id == id, ct);
        return app is null
            ? Result.Failure<BusinessApplicationDto>(Error.NotFound("platform.application_not_found", "Application not found."))
            : Result.Success(Map(app));
    }

    public async Task<Result<BusinessApplicationDto>> MarkUnderReviewAsync(Guid id, Guid reviewerUserId, CancellationToken ct = default)
    {
        var app = await db.BusinessApplications.FirstOrDefaultAsync(x => x.Id == id, ct);
        if (app is null)
            return Result.Failure<BusinessApplicationDto>(Error.NotFound("platform.application_not_found", "Application not found."));

        if (app.Status is ApplicationReviewStatus.Approved or ApplicationReviewStatus.Rejected)
            return Result.Failure<BusinessApplicationDto>(Error.Conflict("platform.already_decided", "Application has already been finalized."));

        app.Status = ApplicationReviewStatus.UnderReview;
        app.ReviewedByUserId = reviewerUserId;
        app.UpdatedAtUtc = DateTime.UtcNow;
        await db.SaveChangesAsync(ct);

        return Result.Success(Map(app));
    }

    public async Task<Result<ApproveApplicationResultDto>> ApproveAndProvisionAsync(
        Guid id,
        Guid reviewerUserId,
        CancellationToken ct = default)
    {
        var app = await db.BusinessApplications.FirstOrDefaultAsync(x => x.Id == id, ct);
        if (app is null)
            return Result.Failure<ApproveApplicationResultDto>(Error.NotFound("platform.application_not_found", "Application not found."));

        if (app.Status == ApplicationReviewStatus.Approved)
            return Result.Failure<ApproveApplicationResultDto>(Error.Conflict("platform.already_approved", "Application is already approved."));
        if (app.Status == ApplicationReviewStatus.Rejected)
            return Result.Failure<ApproveApplicationResultDto>(Error.Conflict("platform.already_rejected", "Rejected applications cannot be approved."));

        var settings = await EnsureSettingsAsync(ct);

        // 1. Provision Tenant in TenantManagement
        var tenantResult = await tenantClient.CreateTenantAsync(
            app.BusinessName,
            app.BusinessType,
            app.OwnerName,
            app.Email,
            app.Phone,
            app.City,
            app.Address,
            app.RegistrationNumber,
            app.LicenseNumber,
            ct);

        if (tenantResult.IsFailure)
            return Result.Failure<ApproveApplicationResultDto>(tenantResult.Error);

        var (tenantId, tenantCode) = tenantResult.Value;

        // 2. Generate secure temporary password meeting ASP.NET Identity complexity
        var tempPassword = GenerateTemporaryPassword();
        var roleName = app.BusinessType == TenantType.Pharmacy
            ? RoleNames.PharmacyAdmin
            : RoleNames.PharmaceuticalAdmin;

        // 3. Provision Initial Tenant Administrator in Identity
        var identityResult = await identityClient.CreateTenantAdminAsync(
            app.Email,
            app.OwnerName,
            tempPassword,
            tenantId,
            app.BusinessType,
            roleName,
            settings.EnforceFirstLoginPasswordChange,
            ct);

        if (identityResult.IsFailure)
            return Result.Failure<ApproveApplicationResultDto>(identityResult.Error);

        var adminUserId = identityResult.Value;

        // 4. Register membership inside TenantManagement
        await tenantClient.RegisterMembershipAsync(tenantId, adminUserId, app.Email, roleName, ct);

        // 5. Record simulated WhatsApp credential dispatch log (never store plaintext password)
        const string dispatchStatus = "Dispatched via WhatsApp (Simulated)";
        db.CredentialDispatchLogs.Add(new CredentialDispatchLog
        {
            ApplicationId = app.Id,
            TenantId = tenantId,
            UserId = adminUserId,
            RecipientPhone = app.Phone,
            RecipientEmail = app.Email,
            Channel = "WhatsApp (Simulated)",
            DeliveryStatus = dispatchStatus
        });

        app.Status = ApplicationReviewStatus.Approved;
        app.ProvisionedTenantId = tenantId;
        app.ProvisionedAdminUserId = adminUserId;
        app.ProvisionedAdminEmail = app.Email;
        app.WhatsAppCredentialDispatchStatus = dispatchStatus;
        app.ReviewedByUserId = reviewerUserId;
        app.ReviewedAtUtc = DateTime.UtcNow;
        app.UpdatedAtUtc = DateTime.UtcNow;

        await db.SaveChangesAsync(ct);

        await auditClient.PublishAsync(new AuditEventMessage(
            null,
            "super_admin",
            reviewerUserId,
            currentUser?.Email ?? "platform-system",
            RoleNames.SuperAdmin,
            "PlatformAdministration",
            "ApplicationApproved",
            "BusinessApplication",
            app.Id.ToString(),
            $"Approved {app.BusinessType} application {app.ReferenceNumber} and provisioned tenant {tenantCode}.",
            DateTime.UtcNow), ct);

        return Result.Success(new ApproveApplicationResultDto(
            Map(app),
            tenantId,
            tenantCode,
            app.Email,
            tempPassword,
            settings.EnforceFirstLoginPasswordChange,
            dispatchStatus));
    }

    public async Task<Result<BusinessApplicationDto>> RejectAsync(
        Guid id,
        RejectApplicationRequest request,
        Guid reviewerUserId,
        CancellationToken ct = default)
    {
        var app = await db.BusinessApplications.FirstOrDefaultAsync(x => x.Id == id, ct);
        if (app is null)
            return Result.Failure<BusinessApplicationDto>(Error.NotFound("platform.application_not_found", "Application not found."));

        if (app.Status == ApplicationReviewStatus.Approved)
            return Result.Failure<BusinessApplicationDto>(Error.Conflict("platform.already_approved", "Approved applications cannot be rejected."));

        app.Status = ApplicationReviewStatus.Rejected;
        app.RejectionReason = request.Reason.Trim();
        app.ReviewedByUserId = reviewerUserId;
        app.ReviewedAtUtc = DateTime.UtcNow;
        app.UpdatedAtUtc = DateTime.UtcNow;
        await db.SaveChangesAsync(ct);

        await auditClient.PublishAsync(new AuditEventMessage(
            null,
            "super_admin",
            reviewerUserId,
            currentUser?.Email ?? "platform-system",
            RoleNames.SuperAdmin,
            "PlatformAdministration",
            "ApplicationRejected",
            "BusinessApplication",
            app.Id.ToString(),
            $"Rejected application {app.ReferenceNumber}.",
            DateTime.UtcNow), ct);

        return Result.Success(Map(app));
    }

    public async Task<Result<PlatformSettingsDto>> GetSettingsAsync(CancellationToken ct = default)
    {
        var s = await EnsureSettingsAsync(ct);
        return Result.Success(new PlatformSettingsDto(
            s.Id, s.PlatformName, s.SupportEmail, s.SupportPhone,
            s.DefaultExpiryAlertDays, s.DefaultLowStockThresholdPharmacy,
            s.DefaultLowStockThresholdPharmaceutical, s.EnforceFirstLoginPasswordChange,
            s.AllowPublicApplications));
    }

    public async Task<Result<PlatformSettingsDto>> UpdateSettingsAsync(
        UpdatePlatformSettingsRequest request,
        CancellationToken ct = default)
    {
        var s = await EnsureSettingsAsync(ct);
        s.PlatformName = request.PlatformName.Trim();
        s.SupportEmail = request.SupportEmail.Trim();
        s.SupportPhone = request.SupportPhone.Trim();
        s.DefaultExpiryAlertDays = Math.Clamp(request.DefaultExpiryAlertDays, 7, 365);
        s.DefaultLowStockThresholdPharmacy = Math.Clamp(request.DefaultLowStockThresholdPharmacy, 1, 1000);
        s.DefaultLowStockThresholdPharmaceutical = Math.Clamp(request.DefaultLowStockThresholdPharmaceutical, 1, 5000);
        s.EnforceFirstLoginPasswordChange = request.EnforceFirstLoginPasswordChange;
        s.AllowPublicApplications = request.AllowPublicApplications;
        s.UpdatedAtUtc = DateTime.UtcNow;

        await db.SaveChangesAsync(ct);
        return await GetSettingsAsync(ct);
    }

    public async Task<Result<PlatformDashboardDto>> GetDashboardAsync(CancellationToken ct = default)
    {
        var apps = await db.BusinessApplications.AsNoTracking().ToListAsync(ct);
        var tenantCounts = await tenantClient.GetTenantCountsAsync(ct);
        var (activePhm, activePhl, suspended) = tenantCounts.Value;

        return Result.Success(new PlatformDashboardDto(
            apps.Count,
            apps.Count(a => a.Status is ApplicationReviewStatus.Submitted or ApplicationReviewStatus.UnderReview),
            apps.Count(a => a.Status == ApplicationReviewStatus.Approved),
            apps.Count(a => a.Status == ApplicationReviewStatus.Rejected),
            activePhm,
            activePhl,
            suspended));
    }

    private async Task<PlatformSetting> EnsureSettingsAsync(CancellationToken ct)
    {
        var s = await db.PlatformSettings.FirstOrDefaultAsync(ct);
        if (s is not null) return s;

        s = new PlatformSetting();
        db.PlatformSettings.Add(s);
        await db.SaveChangesAsync(ct);
        return s;
    }

    private static string GenerateTemporaryPassword()
    {
        const string chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
        var buf = new char[10];
        for (var i = 0; i < buf.Length; i++)
        {
            buf[i] = chars[RandomNumberGenerator.GetInt32(chars.Length)];
        }
        return $"Ec{new string(buf)}1!";
    }

    private static BusinessApplicationDto Map(BusinessApplication a) => new(
        a.Id, a.ReferenceNumber, a.BusinessName, a.BusinessType,
        a.OwnerName, a.Email, a.Phone, a.City, a.Address,
        a.RegistrationNumber, a.LicenseNumber, a.Status.ToString(),
        a.RejectionReason, a.ProvisionedTenantId, a.WhatsAppCredentialDispatchStatus,
        a.CreatedAtUtc, a.ReviewedAtUtc);
}
