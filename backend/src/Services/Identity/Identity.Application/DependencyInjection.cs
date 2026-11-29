using eClinic.Identity.Contracts.Responses;
using eClinic.Identity.Domain.Entities;
using FluentValidation;
using Microsoft.Extensions.DependencyInjection;

namespace eClinic.Identity.Application;

public static class IdentityMappings
{
    public static UserDto ToDto(
        this ApplicationUser user,
        IReadOnlyList<string> roles,
        IReadOnlyList<string> permissions) =>
        new(
            user.Id,
            user.Email ?? string.Empty,
            user.FullName,
            user.TenantId,
            user.TenantType,
            user.IsActive,
            user.MustChangePassword,
            roles,
            permissions,
            user.CreatedAtUtc,
            user.LastLoginAtUtc);
}

public static class DependencyInjection
{
    public static IServiceCollection AddIdentityApplication(this IServiceCollection services)
    {
        services.AddValidatorsFromAssembly(typeof(DependencyInjection).Assembly);
        return services;
    }
}
