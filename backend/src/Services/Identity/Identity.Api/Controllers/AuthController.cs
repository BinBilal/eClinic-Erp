using eClinic.Identity.Application.Abstractions;
using eClinic.Identity.Contracts.Requests;
using eClinic.Identity.Contracts.Responses;
using eClinic.SharedContracts.Tenancy;
using FluentValidation;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace eClinic.Identity.Api.Controllers;

[ApiController]
[Route("api/identity/auth")]
public sealed class AuthController(
    IAuthService authService,
    ICurrentUserService currentUser,
    IValidator<LoginRequest> loginValidator) : ControllerBase
{
    [HttpPost("login")]
    [AllowAnonymous]
    [ProducesResponseType(typeof(ApiResponse<AuthResponse>), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    public async Task<IActionResult> Login([FromBody] LoginRequest request, CancellationToken ct)
    {
        var validation = await loginValidator.ValidateAsync(request, ct);
        if (!validation.IsValid)
            return ValidationProblem(new ValidationProblemDetails(validation.ToDictionary()));

        var ip = HttpContext.Connection.RemoteIpAddress?.ToString() ?? "unknown";
        var ua = Request.Headers.UserAgent.ToString();

        var result = await authService.LoginAsync(request, ip, ua, ct);
        return result.IsSuccess
            ? Ok(new ApiResponse<AuthResponse>(true, result.Value, "Authenticated successfully."))
            : Problem(statusCode: result.Error.StatusCode, title: result.Error.Code, detail: result.Error.Message);
    }

    [HttpPost("refresh")]
    [AllowAnonymous]
    [ProducesResponseType(typeof(ApiResponse<AuthResponse>), StatusCodes.Status200OK)]
    public async Task<IActionResult> Refresh([FromBody] RefreshTokenRequest request, CancellationToken ct)
    {
        var ip = HttpContext.Connection.RemoteIpAddress?.ToString() ?? "unknown";
        var result = await authService.RefreshAsync(request, ip, ct);
        return result.IsSuccess
            ? Ok(new ApiResponse<AuthResponse>(true, result.Value, "Token refreshed."))
            : Problem(statusCode: result.Error.StatusCode, title: result.Error.Code, detail: result.Error.Message);
    }

    [HttpPost("revoke")]
    [Authorize]
    public async Task<IActionResult> Revoke([FromBody] RevokeTokenRequest request, CancellationToken ct)
    {
        var ip = HttpContext.Connection.RemoteIpAddress?.ToString() ?? "unknown";
        var result = await authService.RevokeAsync(request, ip, ct);
        return result.IsSuccess
            ? Ok(new ApiResponse<object>(true, null, "Refresh token revoked."))
            : Problem(statusCode: result.Error.StatusCode, title: result.Error.Code, detail: result.Error.Message);
    }

    [HttpPost("logout")]
    [Authorize]
    public async Task<IActionResult> Logout([FromBody] RevokeTokenRequest? request, CancellationToken ct)
    {
        if (currentUser.UserId is null) return Unauthorized();
        var ip = HttpContext.Connection.RemoteIpAddress?.ToString() ?? "unknown";
        await authService.LogoutAsync(currentUser.UserId.Value, request?.RefreshToken, ip, ct);
        return Ok(new ApiResponse<object>(true, null, "Signed out successfully."));
    }

    [HttpGet("me")]
    [Authorize]
    [ProducesResponseType(typeof(ApiResponse<UserDto>), StatusCodes.Status200OK)]
    public async Task<IActionResult> Me(CancellationToken ct)
    {
        if (currentUser.UserId is null) return Unauthorized();
        var result = await authService.GetCurrentUserAsync(currentUser.UserId.Value, ct);
        return result.IsSuccess
            ? Ok(new ApiResponse<UserDto>(true, result.Value))
            : Problem(statusCode: result.Error.StatusCode, title: result.Error.Code, detail: result.Error.Message);
    }
}
