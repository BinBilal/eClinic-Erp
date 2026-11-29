using eClinic.FileManagement.Contracts;
using eClinic.SharedContracts.Tenancy;
using eClinic.SharedKernel.Results;
using FluentValidation;
using Microsoft.Extensions.DependencyInjection;

namespace eClinic.FileManagement.Application;

public interface IFileStorageService
{
    Task<Result<PagedResponse<StoredFileDto>>> ListAsync(string? category, int page, int pageSize, CancellationToken ct = default);
    Task<Result<StoredFileDto>> UploadAsync(FileUploadInput input, CancellationToken ct = default);
    Task<Result<FileDownloadResult>> DownloadAsync(Guid id, CancellationToken ct = default);
    Task<Result> DeleteAsync(Guid id, CancellationToken ct = default);
}

public static class FileValidationRules
{
    public const long MaxFileSizeBytes = 10 * 1024 * 1024; // 10 MB

    private static readonly Dictionary<string, string[]> AllowedExtensionContentTypes = new(StringComparer.OrdinalIgnoreCase)
    {
        [".pdf"] = ["application/pdf"],
        [".png"] = ["image/png"],
        [".jpg"] = ["image/jpeg", "image/jpg"],
        [".jpeg"] = ["image/jpeg", "image/jpg"],
        [".csv"] = ["text/csv", "application/csv", "application/vnd.ms-excel"],
        [".xlsx"] = ["application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"]
    };

    public static bool IsAllowedExtension(string? fileName, out string extension)
    {
        extension = Path.GetExtension(fileName ?? string.Empty).ToLowerInvariant();
        return !string.IsNullOrWhiteSpace(extension) && AllowedExtensionContentTypes.ContainsKey(extension);
    }

    public static bool IsAllowedContentType(string extension, string? contentType)
    {
        if (string.IsNullOrWhiteSpace(contentType))
            return false;

        var normalizedMime = contentType.Split(';', 2)[0].Trim().ToLowerInvariant();
        return AllowedExtensionContentTypes.TryGetValue(extension, out var allowed) &&
               allowed.Contains(normalizedMime, StringComparer.OrdinalIgnoreCase);
    }

    public static string SanitizeDisplayFileName(string? rawName)
    {
        var baseName = Path.GetFileName(rawName ?? string.Empty).Trim();
        if (string.IsNullOrWhiteSpace(baseName))
            return "file";

        var invalid = Path.GetInvalidFileNameChars();
        var clean = new string(baseName.Where(c => !invalid.Contains(c) && !char.IsControl(c)).ToArray());
        if (string.IsNullOrWhiteSpace(clean))
            clean = "file";

        return clean.Length <= 200 ? clean : clean[..200];
    }
}

public sealed class FileUploadInputValidator : AbstractValidator<FileUploadInput>
{
    public FileUploadInputValidator()
    {
        RuleFor(x => x.FileName).NotEmpty().MaximumLength(255);
        RuleFor(x => x.Length).GreaterThan(0).LessThanOrEqualTo(FileValidationRules.MaxFileSizeBytes);
        RuleFor(x => x.Category).NotEmpty().MaximumLength(60);
    }
}

public static class DependencyInjection
{
    public static IServiceCollection AddFileManagementApplication(this IServiceCollection services)
    {
        services.AddValidatorsFromAssembly(typeof(DependencyInjection).Assembly);
        return services;
    }
}
