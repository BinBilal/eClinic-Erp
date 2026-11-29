using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Security.Cryptography;
using System.Text;
using eClinic.LaboratoryManagement.Application;
using eClinic.LaboratoryManagement.Contracts;
using eClinic.LaboratoryManagement.Domain.Entities;
using eClinic.LaboratoryManagement.Infrastructure.Persistence;
using eClinic.ServiceDefaults;
using eClinic.SharedContracts.Events;
using eClinic.SharedContracts.Tenancy;
using eClinic.SharedKernel.Results;
using eClinic.SharedKernel.Tenancy;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;

namespace eClinic.LaboratoryManagement.Infrastructure;

public sealed class HttpLabFileStorageClient(
    HttpClient httpClient,
    ILogger<HttpLabFileStorageClient> logger) : ILabFileStorageClient
{
    private sealed record UploadedFileEnvelope(Guid Id, string OriginalFileName);

    public async Task<Result<(Guid FileId, string FileName)>> UploadLabReportPdfAsync(
        string requestNumber,
        string fileName,
        byte[] pdfBytes,
        CancellationToken ct = default)
    {
        try
        {
            using var content = new MultipartFormDataContent();
            var fileContent = new ByteArrayContent(pdfBytes);
            fileContent.Headers.ContentType = MediaTypeHeaderValue.Parse("application/pdf");
            content.Add(fileContent, "file", fileName);
            content.Add(new StringContent("lab_reports"), "category");

            using var response = await httpClient.PostAsync("/api/files/upload", content, ct);
            if (!response.IsSuccessStatusCode)
            {
                logger.LogWarning("FileManagement returned {StatusCode} while storing report for {RequestNumber}", response.StatusCode, requestNumber);
                return Result.Failure<(Guid, string)>(Error.Failure("lab.file_upload_failed", $"FileManagement returned {(int)response.StatusCode}."));
            }

            var envelope = await response.Content.ReadFromJsonAsync<ApiResponse<UploadedFileEnvelope>>(ct);
            if (envelope?.Data is null)
            {
                return Result.Failure<(Guid, string)>(Error.Failure("lab.file_upload_empty", "FileManagement returned an empty response."));
            }

            return Result.Success((envelope.Data.Id, envelope.Data.OriginalFileName));
        }
        catch (Exception ex)
        {
            logger.LogWarning(ex, "FileManagement unavailable while archiving lab report for {RequestNumber}", requestNumber);
            return Result.Failure<(Guid, string)>(Error.Failure("lab.file_service_unavailable", "FileManagement service is unavailable."));
        }
    }
}

public sealed class LaboratoryService(
    LaboratoryManagementDbContext db,
    ITenantContext tenantContext,
    ILabFileStorageClient fileClient,
    IAuditEventClient auditClient,
    ICurrentUser? currentUser = null) : ILaboratoryService
{
    public async Task<Result<PagedResponse<LabPatientDto>>> GetPatientsAsync(string? search, int page, int pageSize, CancellationToken ct = default)
    {
        tenantContext.EnsureTenantId();
        page = Math.Max(1, page);
        pageSize = Math.Clamp(pageSize, 1, 200);

        var query = db.LabPatients.AsNoTracking();
        if (!string.IsNullOrWhiteSpace(search))
        {
            var term = search.Trim().ToLowerInvariant();
            query = query.Where(p => p.FullName.ToLower().Contains(term) || p.PatientCode.ToLower().Contains(term) || p.Phone.ToLower().Contains(term));
        }

        var total = await query.CountAsync(ct);
        var items = await query.OrderByDescending(p => p.CreatedAtUtc).Skip((page - 1) * pageSize).Take(pageSize).ToListAsync(ct);
        return Result.Success(new PagedResponse<LabPatientDto>(items.Select(MapPatient).ToList(), total, page, pageSize));
    }

    public async Task<Result<LabPatientDto>> CreatePatientAsync(CreateLabPatientRequest request, CancellationToken ct = default)
    {
        var tenantId = tenantContext.EnsureTenantId();
        var code = $"PAT-{DateTime.UtcNow:yyyyMMdd}-{RandomNumberGenerator.GetInt32(1000, 9999)}";
        var patient = new LabPatient
        {
            TenantId = tenantId,
            PatientCode = code,
            FullName = request.FullName.Trim(),
            Age = request.Age,
            Gender = request.Gender.Trim(),
            Phone = request.Phone.Trim(),
            Notes = request.Notes?.Trim() ?? string.Empty
        };

        db.LabPatients.Add(patient);
        await db.SaveChangesAsync(ct);
        return Result.Success(MapPatient(patient));
    }

    public async Task<Result> DeletePatientAsync(Guid patientId, CancellationToken ct = default)
    {
        tenantContext.EnsureTenantId();
        var patient = await db.LabPatients.FirstOrDefaultAsync(p => p.Id == patientId, ct);
        if (patient is null)
            return Result.Failure(Error.NotFound("lab.patient_not_found", "Lab patient not found."));

        patient.IsDeleted = true;
        patient.DeletedAtUtc = DateTime.UtcNow;
        await db.SaveChangesAsync(ct);
        return Result.Success();
    }

    public async Task<Result<PagedResponse<LabTestDto>>> GetTestsAsync(string? status, string? search, int page, int pageSize, CancellationToken ct = default)
    {
        tenantContext.EnsureTenantId();
        page = Math.Max(1, page);
        pageSize = Math.Clamp(pageSize, 1, 200);

        var query = db.LabTestRequests.Include(t => t.Patient).AsNoTracking();
        if (!string.IsNullOrWhiteSpace(status) && Enum.TryParse<LabRequestStatus>(status, true, out var parsed))
            query = query.Where(t => t.Status == parsed);
        if (!string.IsNullOrWhiteSpace(search))
        {
            var term = search.Trim().ToLowerInvariant();
            query = query.Where(t => t.RequestNumber.ToLower().Contains(term) || t.TestName.ToLower().Contains(term) || t.Patient.FullName.ToLower().Contains(term));
        }

        var total = await query.CountAsync(ct);
        var items = await query.OrderByDescending(t => t.CreatedAtUtc).Skip((page - 1) * pageSize).Take(pageSize).ToListAsync(ct);
        return Result.Success(new PagedResponse<LabTestDto>(items.Select(MapTest).ToList(), total, page, pageSize));
    }

    public async Task<Result<LabTestDto>> RegisterTestAsync(CreateLabTestRequest request, CancellationToken ct = default)
    {
        var tenantId = tenantContext.EnsureTenantId();
        var patient = await db.LabPatients.FirstOrDefaultAsync(p => p.Id == request.PatientId, ct);
        if (patient is null)
            return Result.Failure<LabTestDto>(Error.NotFound("lab.patient_not_found", "Lab patient not found."));

        var reqNum = $"LAB-{DateTime.UtcNow:yyyyMMdd}-{RandomNumberGenerator.GetInt32(1000, 9999)}";
        var test = new LabTestRequest
        {
            TenantId = tenantId,
            RequestNumber = reqNum,
            PatientId = patient.Id,
            Patient = patient,
            TestName = request.TestName.Trim(),
            TestCategory = request.TestCategory.Trim(),
            RequestedByClinician = request.RequestedByClinician?.Trim() ?? "Duty Pharmacist",
            Status = LabRequestStatus.Pending
        };

        db.LabTestRequests.Add(test);
        await db.SaveChangesAsync(ct);
        return Result.Success(MapTest(test));
    }

    public async Task<Result<LabTestDto>> RecordResultsAsync(Guid testId, RecordLabResultsRequest request, CancellationToken ct = default)
    {
        var tenantId = tenantContext.EnsureTenantId();
        var test = await db.LabTestRequests.Include(t => t.Patient).FirstOrDefaultAsync(t => t.Id == testId, ct);
        if (test is null)
            return Result.Failure<LabTestDto>(Error.NotFound("lab.test_not_found", "Lab test request not found."));

        test.ResultSummary = request.ResultSummary.Trim();
        test.ResultValues = request.ResultValues.Trim();
        test.ReferenceRange = request.ReferenceRange?.Trim() ?? "Standard Clinical Range";
        test.ClinicalNotes = request.ClinicalNotes?.Trim() ?? string.Empty;
        test.Status = LabRequestStatus.Answered;
        test.AnsweredAtUtc = DateTime.UtcNow;
        test.UpdatedAtUtc = DateTime.UtcNow;

        await db.SaveChangesAsync(ct);

        await auditClient.PublishAsync(new AuditEventMessage(
            tenantId,
            "tenant",
            currentUser?.UserId,
            currentUser?.Email ?? string.Empty,
            tenantContext.TenantType,
            "LaboratoryManagement",
            "LabResultsRecorded",
            "LabTestRequest",
            test.Id.ToString(),
            $"Recorded results for lab request {test.RequestNumber} ({test.TestName}).",
            DateTime.UtcNow), ct);

        return Result.Success(MapTest(test));
    }

    public async Task<Result<LabReportPreviewDto>> GenerateAndPreviewReportAsync(Guid testId, CancellationToken ct = default)
    {
        var tenantId = tenantContext.EnsureTenantId();
        var test = await db.LabTestRequests.Include(t => t.Patient).FirstOrDefaultAsync(t => t.Id == testId, ct);
        if (test is null)
            return Result.Failure<LabReportPreviewDto>(Error.NotFound("lab.test_not_found", "Lab test request not found."));
        if (test.Status != LabRequestStatus.Answered)
            return Result.Failure<LabReportPreviewDto>(Error.Validation("lab.results_pending", "Results must be recorded before generating a report."));

        var dirty = false;
        if (!test.ReportGenerated)
        {
            test.ReportGenerated = true;
            test.ReportGeneratedAtUtc = DateTime.UtcNow;
            dirty = true;
        }

        if (!test.ReportFileId.HasValue)
        {
            var suggestedName = $"{test.RequestNumber}-{test.Patient.PatientCode}.pdf";
            var pdfBytes = BuildMinimalLabReportPdf(test);
            var uploadRes = await fileClient.UploadLabReportPdfAsync(test.RequestNumber, suggestedName, pdfBytes, ct);
            if (uploadRes.IsSuccess)
            {
                test.ReportFileId = uploadRes.Value.FileId;
                test.ReportFileName = uploadRes.Value.FileName;
                dirty = true;
            }
        }

        if (dirty)
        {
            test.UpdatedAtUtc = DateTime.UtcNow;
            await db.SaveChangesAsync(ct);

            await auditClient.PublishAsync(new AuditEventMessage(
                tenantId,
                "tenant",
                currentUser?.UserId,
                currentUser?.Email ?? string.Empty,
                tenantContext.TenantType,
                "LaboratoryManagement",
                "LabReportGenerated",
                "LabTestRequest",
                test.Id.ToString(),
                $"Generated report for {test.RequestNumber}" + (test.ReportFileId.HasValue ? $" (FileId: {test.ReportFileId})." : "."),
                DateTime.UtcNow), ct);
        }

        return Result.Success(new LabReportPreviewDto(
            test.RequestNumber,
            test.Patient.PatientCode,
            test.Patient.FullName,
            test.Patient.Age,
            test.Patient.Gender,
            test.Patient.Phone,
            test.TestName,
            test.TestCategory,
            test.ResultSummary ?? string.Empty,
            test.ResultValues ?? string.Empty,
            test.ReferenceRange ?? string.Empty,
            test.ClinicalNotes ?? string.Empty,
            test.ReportGeneratedAtUtc ?? DateTime.UtcNow,
            test.ReportFileId,
            test.ReportFileName,
            test.WhatsAppDeliveryStatus));
    }

    public async Task<Result<LabTestDto>> ShareViaWhatsAppAsync(
        Guid testId,
        ShareLabReportWhatsAppRequest? request,
        CancellationToken ct = default)
    {
        var tenantId = tenantContext.EnsureTenantId();
        var test = await db.LabTestRequests.Include(t => t.Patient).FirstOrDefaultAsync(t => t.Id == testId, ct);
        if (test is null)
            return Result.Failure<LabTestDto>(Error.NotFound("lab.test_not_found", "Lab test request not found."));
        if (test.Status != LabRequestStatus.Answered)
            return Result.Failure<LabTestDto>(Error.Validation("lab.results_pending", "Cannot share an unanswered lab report."));

        // Ensure PDF report is generated and stored in FileManagement before sharing
        if (!test.ReportGenerated || !test.ReportFileId.HasValue)
        {
            var suggestedName = $"{test.RequestNumber}-{test.Patient.PatientCode}.pdf";
            var pdfBytes = BuildMinimalLabReportPdf(test);
            var uploadRes = await fileClient.UploadLabReportPdfAsync(test.RequestNumber, suggestedName, pdfBytes, ct);
            if (uploadRes.IsSuccess)
            {
                test.ReportFileId = uploadRes.Value.FileId;
                test.ReportFileName = uploadRes.Value.FileName;
            }
        }

        var targetPhone = string.IsNullOrWhiteSpace(request?.RecipientPhone) ? test.Patient.Phone : request.RecipientPhone.Trim();
        test.ReportGenerated = true;
        test.ReportGeneratedAtUtc ??= DateTime.UtcNow;
        test.WhatsAppDeliveryStatus = $"Sent to {targetPhone} (Simulated)";
        test.WhatsAppSharedAtUtc = DateTime.UtcNow;
        test.UpdatedAtUtc = DateTime.UtcNow;

        await db.SaveChangesAsync(ct);

        await auditClient.PublishAsync(new AuditEventMessage(
            tenantId,
            "tenant",
            currentUser?.UserId,
            currentUser?.Email ?? string.Empty,
            tenantContext.TenantType,
            "LaboratoryManagement",
            "LabReportSharedWhatsApp",
            "LabTestRequest",
            test.Id.ToString(),
            $"Shared lab report {test.RequestNumber} via simulated WhatsApp workflow" + (test.ReportFileId.HasValue ? $" (FileId: {test.ReportFileId})." : "."),
            DateTime.UtcNow), ct);

        return Result.Success(MapTest(test));
    }

    private static byte[] BuildMinimalLabReportPdf(LabTestRequest test)
    {
        static string Esc(string s) => (s ?? string.Empty).Replace("\\", "\\\\").Replace("(", "\\(").Replace(")", "\\)");

        var lines = new[]
        {
            "eClinic ERP - Clinical Laboratory Report",
            $"Request: {test.RequestNumber} | Patient: {test.Patient.FullName} ({test.Patient.PatientCode})",
            $"Age/Gender: {test.Patient.Age} / {test.Patient.Gender} | Phone: {test.Patient.Phone}",
            $"Test: {test.TestName} ({test.TestCategory})",
            $"Summary: {test.ResultSummary}",
            $"Values: {test.ResultValues}",
            $"Reference Range: {test.ReferenceRange}",
            $"Clinical Notes: {test.ClinicalNotes}"
        };

        var streamBuilder = new StringBuilder("BT /F1 11 Tf 40 760 Td 16 TL ");
        foreach (var line in lines)
        {
            streamBuilder.Append($"({Esc(line)}) Tj T* ");
        }
        streamBuilder.Append("ET");

        var contentStream = streamBuilder.ToString();
        var pdfText =
            "%PDF-1.4\n" +
            "1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n" +
            "2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n" +
            "3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >> endobj\n" +
            $"4 0 obj << /Length {Encoding.ASCII.GetByteCount(contentStream)} >> stream\n{contentStream}\nendstream endobj\n" +
            "5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj\n" +
            "trailer << /Root 1 0 R >>\n%%EOF\n";

        return Encoding.ASCII.GetBytes(pdfText);
    }

    private static LabPatientDto MapPatient(LabPatient p) => new(
        p.Id, p.TenantId, p.PatientCode, p.FullName, p.Age, p.Gender, p.Phone, p.Notes, p.CreatedAtUtc);

    private static LabTestDto MapTest(LabTestRequest t) => new(
        t.Id, t.TenantId, t.RequestNumber, t.PatientId,
        t.Patient?.PatientCode ?? string.Empty,
        t.Patient?.FullName ?? string.Empty,
        t.Patient?.Phone ?? string.Empty,
        t.TestName, t.TestCategory, t.RequestedByClinician,
        t.Status.ToString(), t.ResultSummary, t.ResultValues, t.ReferenceRange,
        t.ClinicalNotes, t.AnsweredAtUtc, t.ReportGenerated, t.ReportFileId, t.ReportFileName,
        t.WhatsAppDeliveryStatus, t.WhatsAppSharedAtUtc, t.CreatedAtUtc);
}

public static class DependencyInjection
{
    public static IServiceCollection AddLaboratoryManagementInfrastructure(
        this IServiceCollection services,
        IConfiguration configuration)
    {
        var connectionString = configuration.GetConnectionString("LaboratoryManagementDb")
            ?? configuration.GetConnectionString("DefaultConnection")
            ?? "Host=localhost;Port=5432;Database=eclinic_erp;Username=postgres;Password=postgres";

        services.AddDbContext<LaboratoryManagementDbContext>(options =>
            options.UseNpgsql(connectionString, npgsql =>
                npgsql.MigrationsHistoryTable("__EFMigrationsHistory", LaboratoryManagementDbContext.SchemaName)));

        services.AddEClinicInternalClients(configuration);
        var urls = configuration.GetSection("Services").Get<InternalServiceUrls>() ?? new InternalServiceUrls();
        services.AddHttpClient<ILabFileStorageClient, HttpLabFileStorageClient>(c =>
        {
            c.BaseAddress = new Uri(urls.FileManagement);
            c.Timeout = TimeSpan.FromSeconds(15);
        }).AddHttpMessageHandler<ServiceForwardingHandler>();

        services.AddScoped<ILaboratoryService, LaboratoryService>();
        services.AddLaboratoryManagementApplication();
        return services;
    }
}
