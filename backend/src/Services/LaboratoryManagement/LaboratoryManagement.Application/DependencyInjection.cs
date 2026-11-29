using eClinic.LaboratoryManagement.Contracts;
using eClinic.SharedContracts.Tenancy;
using eClinic.SharedKernel.Results;
using FluentValidation;
using Microsoft.Extensions.DependencyInjection;

namespace eClinic.LaboratoryManagement.Application;

public interface ILaboratoryService
{
    Task<Result<PagedResponse<LabPatientDto>>> GetPatientsAsync(string? search, int page, int pageSize, CancellationToken ct = default);
    Task<Result<LabPatientDto>> CreatePatientAsync(CreateLabPatientRequest request, CancellationToken ct = default);
    Task<Result> DeletePatientAsync(Guid patientId, CancellationToken ct = default);

    Task<Result<PagedResponse<LabTestDto>>> GetTestsAsync(string? status, string? search, int page, int pageSize, CancellationToken ct = default);
    Task<Result<LabTestDto>> RegisterTestAsync(CreateLabTestRequest request, CancellationToken ct = default);
    Task<Result<LabTestDto>> RecordResultsAsync(Guid testId, RecordLabResultsRequest request, CancellationToken ct = default);
    Task<Result<LabReportPreviewDto>> GenerateAndPreviewReportAsync(Guid testId, CancellationToken ct = default);
    Task<Result<LabTestDto>> ShareViaWhatsAppAsync(Guid testId, ShareLabReportWhatsAppRequest? request, CancellationToken ct = default);
}

public interface ILabFileStorageClient
{
    Task<Result<(Guid FileId, string FileName)>> UploadLabReportPdfAsync(
        string requestNumber,
        string fileName,
        byte[] pdfBytes,
        CancellationToken ct = default);
}

public sealed class CreateLabPatientValidator : AbstractValidator<CreateLabPatientRequest>
{
    public CreateLabPatientValidator()
    {
        RuleFor(x => x.FullName).NotEmpty().MaximumLength(180);
        RuleFor(x => x.Age).InclusiveBetween(0, 130);
        RuleFor(x => x.Gender).NotEmpty().MaximumLength(20);
        RuleFor(x => x.Phone).NotEmpty().MaximumLength(40);
    }
}

public sealed class CreateLabTestValidator : AbstractValidator<CreateLabTestRequest>
{
    public CreateLabTestValidator()
    {
        RuleFor(x => x.PatientId).NotEmpty();
        RuleFor(x => x.TestName).NotEmpty().MaximumLength(180);
        RuleFor(x => x.TestCategory).NotEmpty().MaximumLength(100);
    }
}

public sealed class RecordLabResultsValidator : AbstractValidator<RecordLabResultsRequest>
{
    public RecordLabResultsValidator()
    {
        RuleFor(x => x.ResultSummary).NotEmpty().MaximumLength(500);
        RuleFor(x => x.ResultValues).NotEmpty().MaximumLength(2000);
    }
}

public static class DependencyInjection
{
    public static IServiceCollection AddLaboratoryManagementApplication(this IServiceCollection services)
    {
        services.AddValidatorsFromAssembly(typeof(DependencyInjection).Assembly);
        return services;
    }
}
