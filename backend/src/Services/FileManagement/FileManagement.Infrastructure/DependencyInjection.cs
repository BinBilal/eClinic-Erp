using System.Security.Cryptography;
using eClinic.FileManagement.Application;
using eClinic.FileManagement.Contracts;
using eClinic.FileManagement.Domain.Entities;
using eClinic.FileManagement.Infrastructure.Persistence;
using eClinic.ServiceDefaults;
using eClinic.SharedContracts.Events;
using eClinic.SharedContracts.Tenancy;
using eClinic.SharedKernel.Results;
using eClinic.SharedKernel.Tenancy;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;

namespace eClinic.FileManagement.Infrastructure;

public sealed class FileStorageOptions
{
    public string RootPath { get; set; } = Path.Combine(Path.GetTempPath(), "eclinic-storage");
}

public sealed class FileStorageService(
    FileManagementDbContext db,
    ITenantContext tenantContext,
    FileStorageOptions storageOptions,
    IAuditEventClient auditClient,
    ICurrentUser? currentUser = null) : IFileStorageService
{
    public async Task<Result<PagedResponse<StoredFileDto>>> ListAsync(
        string? category,
        int page,
        int pageSize,
        CancellationToken ct = default)
    {
        if (!tenantContext.IsAuthenticated || (!tenantContext.IsSuperAdmin && !tenantContext.HasTenant))
            return Result.Failure<PagedResponse<StoredFileDto>>(
                Error.Forbidden("files.scope_required", "Valid platform or tenant scope is required."));

        page = Math.Max(1, page);
        pageSize = Math.Clamp(pageSize, 1, 200);

        var query = db.StoredFiles.AsNoTracking();
        if (!string.IsNullOrWhiteSpace(category))
        {
            var cat = category.Trim().ToLowerInvariant();
            query = query.Where(f => f.Category.ToLower() == cat);
        }

        var total = await query.CountAsync(ct);
        var items = await query
            .OrderByDescending(f => f.CreatedAtUtc)
            .Skip((page - 1) * pageSize)
            .Take(pageSize)
            .Select(f => new StoredFileDto(
                f.Id, f.TenantId, f.Scope, f.OriginalFileName, f.Category,
                f.ContentType, f.SizeBytes, f.Sha256Checksum, f.UploadedByEmail, f.CreatedAtUtc))
            .ToListAsync(ct);

        return Result.Success(new PagedResponse<StoredFileDto>(items, page, pageSize, total));
    }

    public async Task<Result<StoredFileDto>> UploadAsync(FileUploadInput input, CancellationToken ct = default)
    {
        if (!tenantContext.IsAuthenticated || (!tenantContext.IsSuperAdmin && !tenantContext.HasTenant))
            return Result.Failure<StoredFileDto>(
                Error.Forbidden("files.scope_required", "Valid platform or tenant scope is required."));

        if (input.Length <= 0 || input.Length > FileValidationRules.MaxFileSizeBytes)
            return Result.Failure<StoredFileDto>(
                Error.Validation("files.invalid_size", $"File size must be between 1 byte and {FileValidationRules.MaxFileSizeBytes / (1024 * 1024)} MB."));

        if (!FileValidationRules.IsAllowedExtension(input.FileName, out var extension))
            return Result.Failure<StoredFileDto>(
                Error.Validation("files.unsupported_extension", "Allowed file types are .pdf, .png, .jpg, .jpeg, .csv, and .xlsx."));

        if (!FileValidationRules.IsAllowedContentType(extension, input.ContentType))
            return Result.Failure<StoredFileDto>(
                Error.Validation("files.unsupported_mime", $"Content type '{input.ContentType}' is not allowed for '{extension}' files."));

        var scope = ResolveScopeKey();
        Guid? effectiveTenantId = tenantContext.IsSuperAdmin ? null : tenantContext.EnsureTenantId();
        var scopeFolder = effectiveTenantId.HasValue ? effectiveTenantId.Value.ToString("N") : "platform";
        var storageKey = $"{scopeFolder}/{Guid.NewGuid():N}{extension}";

        var physicalPath = ResolveConfinedPath(storageKey);
        var parentDir = Path.GetDirectoryName(physicalPath)!;
        Directory.CreateDirectory(parentDir);

        string checksum;
        long bytesWritten;
        await using (var fs = new FileStream(physicalPath, FileMode.CreateNew, FileAccess.Write, FileShare.None, 81920, useAsync: true))
        {
            using var sha256 = SHA256.Create();
            var buffer = new byte[81920];
            long totalRead = 0;
            int read;
            while ((read = await input.Content.ReadAsync(buffer, ct)) > 0)
            {
                totalRead += read;
                if (totalRead > FileValidationRules.MaxFileSizeBytes)
                {
                    fs.Close();
                    File.Delete(physicalPath);
                    return Result.Failure<StoredFileDto>(
                        Error.Validation("files.size_exceeded", "Stream exceeded maximum allowed file size."));
                }
                sha256.TransformBlock(buffer, 0, read, null, 0);
                await fs.WriteAsync(buffer.AsMemory(0, read), ct);
            }
            sha256.TransformFinalBlock([], 0, 0);
            checksum = Convert.ToHexString(sha256.Hash!).ToLowerInvariant();
            bytesWritten = totalRead;
        }

        if (bytesWritten <= 0)
        {
            if (File.Exists(physicalPath))
                File.Delete(physicalPath);
            return Result.Failure<StoredFileDto>(Error.Validation("files.empty", "Uploaded file stream is empty."));
        }

        var safeOriginalName = FileValidationRules.SanitizeDisplayFileName(input.FileName);
        var entity = new StoredFileMetadata
        {
            TenantId = effectiveTenantId,
            Scope = scope,
            OriginalFileName = safeOriginalName,
            Category = string.IsNullOrWhiteSpace(input.Category) ? "general" : input.Category.Trim().ToLowerInvariant(),
            ContentType = input.ContentType.Split(';', 2)[0].Trim().ToLowerInvariant(),
            SizeBytes = bytesWritten,
            Sha256Checksum = checksum,
            StorageKey = storageKey,
            UploadedByUserId = currentUser?.UserId,
            UploadedByEmail = currentUser?.Email ?? string.Empty
        };

        db.StoredFiles.Add(entity);
        await db.SaveChangesAsync(ct);

        await auditClient.PublishAsync(new AuditEventMessage(
            effectiveTenantId,
            scope,
            currentUser?.UserId,
            currentUser?.Email ?? string.Empty,
            tenantContext.IsSuperAdmin ? "SuperAdmin" : tenantContext.TenantType,
            "FileManagement",
            "FileUploaded",
            "StoredFileMetadata",
            entity.Id.ToString(),
            $"Uploaded file {safeOriginalName} ({bytesWritten} bytes).",
            DateTime.UtcNow), ct);

        return Result.Success(new StoredFileDto(
            entity.Id, entity.TenantId, entity.Scope, entity.OriginalFileName, entity.Category,
            entity.ContentType, entity.SizeBytes, entity.Sha256Checksum, entity.UploadedByEmail, entity.CreatedAtUtc));
    }

    public async Task<Result<FileDownloadResult>> DownloadAsync(Guid id, CancellationToken ct = default)
    {
        if (!tenantContext.IsAuthenticated || (!tenantContext.IsSuperAdmin && !tenantContext.HasTenant))
            return Result.Failure<FileDownloadResult>(
                Error.Forbidden("files.scope_required", "Valid platform or tenant scope is required."));

        var meta = await db.StoredFiles.AsNoTracking().FirstOrDefaultAsync(f => f.Id == id, ct);
        if (meta is null)
            return Result.Failure<FileDownloadResult>(Error.NotFound("files.not_found", "File not found."));

        var physicalPath = ResolveConfinedPath(meta.StorageKey);
        if (!File.Exists(physicalPath))
            return Result.Failure<FileDownloadResult>(Error.NotFound("files.blob_missing", "Stored file content is unavailable."));

        var stream = new FileStream(physicalPath, FileMode.Open, FileAccess.Read, FileShare.Read, 81920, useAsync: true);
        return Result.Success(new FileDownloadResult(stream, meta.ContentType, meta.OriginalFileName));
    }

    public async Task<Result> DeleteAsync(Guid id, CancellationToken ct = default)
    {
        if (!tenantContext.IsAuthenticated || (!tenantContext.IsSuperAdmin && !tenantContext.HasTenant))
            return Result.Failure(Error.Forbidden("files.scope_required", "Valid platform or tenant scope is required."));

        var meta = await db.StoredFiles.FirstOrDefaultAsync(f => f.Id == id, ct);
        if (meta is null)
            return Result.Failure(Error.NotFound("files.not_found", "File not found."));

        var physicalPath = ResolveConfinedPath(meta.StorageKey);
        meta.IsDeleted = true;
        meta.DeletedAtUtc = DateTime.UtcNow;
        meta.UpdatedAtUtc = DateTime.UtcNow;
        await db.SaveChangesAsync(ct);

        if (File.Exists(physicalPath))
            File.Delete(physicalPath);

        await auditClient.PublishAsync(new AuditEventMessage(
            meta.TenantId,
            meta.Scope,
            currentUser?.UserId,
            currentUser?.Email ?? string.Empty,
            tenantContext.IsSuperAdmin ? "SuperAdmin" : tenantContext.TenantType,
            "FileManagement",
            "FileDeleted",
            "StoredFileMetadata",
            meta.Id.ToString(),
            $"Deleted file {meta.OriginalFileName}.",
            DateTime.UtcNow), ct);

        return Result.Success();
    }

    public string ResolveConfinedPath(string relativeStorageKey)
    {
        var fullRoot = Path.GetFullPath(storageOptions.RootPath);
        var normalizedRoot = fullRoot.EndsWith(Path.DirectorySeparatorChar)
            ? fullRoot
            : fullRoot + Path.DirectorySeparatorChar;

        var combined = Path.GetFullPath(Path.Combine(fullRoot, relativeStorageKey));
        var comparison = OperatingSystem.IsWindows() ? StringComparison.OrdinalIgnoreCase : StringComparison.Ordinal;
        if (!combined.StartsWith(normalizedRoot, comparison))
            throw new UnauthorizedAccessException("Storage path traversal attempt blocked.");

        return combined;
    }

    private string ResolveScopeKey()
    {
        if (tenantContext.IsSuperAdmin)
            return "super_admin";

        return string.Equals(tenantContext.TenantType, TenantType.Pharmaceutical.ToString(), StringComparison.OrdinalIgnoreCase)
            ? "pharmaceutical"
            : "pharmacy";
    }
}

public static class DependencyInjection
{
    public static IServiceCollection AddFileManagementInfrastructure(
        this IServiceCollection services,
        IConfiguration configuration)
    {
        var connectionString = configuration.GetConnectionString("FileManagementDb")
            ?? configuration.GetConnectionString("DefaultConnection")
            ?? "Host=localhost;Port=5432;Database=eclinic_erp;Username=postgres;Password=postgres";

        services.AddDbContext<FileManagementDbContext>(options =>
            options.UseNpgsql(connectionString, npgsql =>
                npgsql.MigrationsHistoryTable("__EFMigrationsHistory", FileManagementDbContext.SchemaName)));

        var rootPath = configuration["FileStorage:RootPath"]
            ?? Path.Combine(Path.GetTempPath(), "eclinic-storage");
        services.AddSingleton(new FileStorageOptions { RootPath = rootPath });

        services.AddEClinicInternalClients(configuration);
        services.AddScoped<IFileStorageService, FileStorageService>();
        services.AddFileManagementApplication();
        return services;
    }
}
