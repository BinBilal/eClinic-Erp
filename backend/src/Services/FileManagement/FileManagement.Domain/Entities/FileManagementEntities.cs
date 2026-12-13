using eClinic.SharedKernel.Primitives;

namespace eClinic.FileManagement.Domain.Entities;

public class StoredFileMetadata : Entity, ISoftDeletable
{
    public Guid? TenantId { get; set; }
    public string Scope { get; set; } = string.Empty; // super_admin | pharmacy | pharmaceutical
    public string OriginalFileName { get; set; } = string.Empty;
    public string Category { get; set; } = "general";
    public string ContentType { get; set; } = "application/pdf";
    public long SizeBytes { get; set; }
    public string Sha256Checksum { get; set; } = string.Empty;
    public string StorageKey { get; set; } = string.Empty;
    public Guid? UploadedByUserId { get; set; }
    public string UploadedByEmail { get; set; } = string.Empty;
    public bool IsDeleted { get; set; }
    public DateTime? DeletedAtUtc { get; set; }
}
