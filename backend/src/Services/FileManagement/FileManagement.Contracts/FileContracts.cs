namespace eClinic.FileManagement.Contracts;

public sealed record StoredFileDto(
    Guid Id,
    Guid? TenantId,
    string Scope,
    string OriginalFileName,
    string Category,
    string ContentType,
    long SizeBytes,
    string Sha256Checksum,
    string UploadedByEmail,
    DateTime CreatedAtUtc);

public sealed record FileUploadInput(
    string FileName,
    string ContentType,
    long Length,
    Stream Content,
    string Category = "general");

public sealed record FileDownloadResult(
    Stream Content,
    string ContentType,
    string DownloadFileName);
