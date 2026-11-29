using eClinic.SharedKernel.Primitives;

namespace eClinic.LaboratoryManagement.Domain.Entities;

public enum LabRequestStatus
{
    Pending = 0,
    Answered = 1
}

public class LabPatient : TenantEntity
{
    public string PatientCode { get; set; } = string.Empty;
    public string FullName { get; set; } = string.Empty;
    public int Age { get; set; }
    public string Gender { get; set; } = "Male";
    public string Phone { get; set; } = string.Empty;
    public string Notes { get; set; } = string.Empty;
    public ICollection<LabTestRequest> TestRequests { get; set; } = [];
}

public class LabTestRequest : TenantEntity
{
    public string RequestNumber { get; set; } = string.Empty;
    public Guid PatientId { get; set; }
    public LabPatient Patient { get; set; } = null!;
    public string TestName { get; set; } = string.Empty;
    public string TestCategory { get; set; } = string.Empty;
    public string RequestedByClinician { get; set; } = string.Empty;
    public LabRequestStatus Status { get; set; } = LabRequestStatus.Pending;
    public string? ResultSummary { get; set; }
    public string? ResultValues { get; set; }
    public string? ReferenceRange { get; set; }
    public string? ClinicalNotes { get; set; }
    public DateTime? AnsweredAtUtc { get; set; }
    public bool ReportGenerated { get; set; }
    public DateTime? ReportGeneratedAtUtc { get; set; }
    public Guid? ReportFileId { get; set; }
    public string? ReportFileName { get; set; }
    public string WhatsAppDeliveryStatus { get; set; } = "Not Sent";
    public DateTime? WhatsAppSharedAtUtc { get; set; }
}
