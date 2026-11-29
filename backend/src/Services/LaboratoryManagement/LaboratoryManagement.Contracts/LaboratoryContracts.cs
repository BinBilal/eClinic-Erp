namespace eClinic.LaboratoryManagement.Contracts;

public sealed record CreateLabPatientRequest(
    string FullName,
    int Age,
    string Gender,
    string Phone,
    string? Notes);

public sealed record CreateLabTestRequest(
    Guid PatientId,
    string TestName,
    string TestCategory,
    string? RequestedByClinician);

public sealed record RecordLabResultsRequest(
    string ResultSummary,
    string ResultValues,
    string? ReferenceRange,
    string? ClinicalNotes);

public sealed record ShareLabReportWhatsAppRequest(string? RecipientPhone);

public sealed record LabPatientDto(
    Guid Id,
    Guid TenantId,
    string PatientCode,
    string FullName,
    int Age,
    string Gender,
    string Phone,
    string Notes,
    DateTime CreatedAtUtc);

public sealed record LabTestDto(
    Guid Id,
    Guid TenantId,
    string RequestNumber,
    Guid PatientId,
    string PatientCode,
    string PatientName,
    string PatientPhone,
    string TestName,
    string TestCategory,
    string RequestedByClinician,
    string Status,
    string? ResultSummary,
    string? ResultValues,
    string? ReferenceRange,
    string? ClinicalNotes,
    DateTime? AnsweredAtUtc,
    bool ReportGenerated,
    Guid? ReportFileId,
    string? ReportFileName,
    string WhatsAppDeliveryStatus,
    DateTime? WhatsAppSharedAtUtc,
    DateTime CreatedAtUtc);

public sealed record LabReportPreviewDto(
    string RequestNumber,
    string PatientCode,
    string PatientName,
    int PatientAge,
    string PatientGender,
    string PatientPhone,
    string TestName,
    string TestCategory,
    string ResultSummary,
    string ResultValues,
    string ReferenceRange,
    string ClinicalNotes,
    DateTime GeneratedAtUtc,
    Guid? ReportFileId,
    string? ReportFileName,
    string WhatsAppDeliveryStatus);
