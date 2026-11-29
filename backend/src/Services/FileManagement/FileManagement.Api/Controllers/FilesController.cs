using eClinic.FileManagement.Application;
using eClinic.FileManagement.Contracts;
using eClinic.ServiceDefaults;
using eClinic.SharedContracts.Authorization;
using eClinic.SharedContracts.Tenancy;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace eClinic.FileManagement.Api.Controllers;

[ApiController]
[Route("api/files")]
[Authorize]
public sealed class FilesController(IFileStorageService fileStorageService) : ControllerBase
{
    [HttpGet]
    [RequirePermission(Permissions.FilesRead)]
    public async Task<IActionResult> List(
        [FromQuery] string? category,
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 50,
        CancellationToken ct = default)
    {
        var res = await fileStorageService.ListAsync(category, page, pageSize, ct);
        return res.IsSuccess
            ? Ok(new ApiResponse<PagedResponse<StoredFileDto>>(true, res.Value))
            : res.ToActionResult();
    }

    [HttpPost("upload")]
    [RequirePermission(Permissions.FilesManage)]
    [Consumes("multipart/form-data")]
    [RequestSizeLimit(FileValidationRules.MaxFileSizeBytes)]
    public async Task<IActionResult> Upload(
        IFormFile file,
        [FromForm] string category = "general",
        CancellationToken ct = default)
    {
        if (file is null || file.Length == 0)
        {
            return BadRequest(new ProblemDetails
            {
                Status = StatusCodes.Status400BadRequest,
                Title = "files.missing_file",
                Detail = "A non-empty file upload is required."
            });
        }

        await using var stream = file.OpenReadStream();
        var input = new FileUploadInput(file.FileName, file.ContentType, file.Length, stream, category);
        var res = await fileStorageService.UploadAsync(input, ct);

        return res.IsSuccess
            ? Ok(new ApiResponse<StoredFileDto>(true, res.Value, "File uploaded successfully."))
            : res.ToActionResult();
    }

    [HttpGet("{id:guid}/download")]
    [RequirePermission(Permissions.FilesRead)]
    public async Task<IActionResult> Download(Guid id, CancellationToken ct)
    {
        var res = await fileStorageService.DownloadAsync(id, ct);
        if (res.IsFailure)
            return res.ToActionResult();

        return File(res.Value.Content, res.Value.ContentType, res.Value.DownloadFileName);
    }

    [HttpDelete("{id:guid}")]
    [RequirePermission(Permissions.FilesManage)]
    public async Task<IActionResult> Delete(Guid id, CancellationToken ct)
    {
        var res = await fileStorageService.DeleteAsync(id, ct);
        return res.ToActionResult("File deleted.");
    }
}
