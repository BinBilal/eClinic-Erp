using eClinic.NotificationManagement.Contracts;
using eClinic.SharedContracts.Tenancy;
using eClinic.SharedKernel.Results;
using FluentValidation;
using Microsoft.Extensions.DependencyInjection;

namespace eClinic.NotificationManagement.Application;

public interface INotificationService
{
    Task<Result<PagedResponse<InAppNotificationDto>>> GetNotificationsAsync(bool unreadOnly, int page, int pageSize, CancellationToken ct = default);
    Task<Result<int>> GetUnreadCountAsync(CancellationToken ct = default);
    Task<Result<InAppNotificationDto>> CreateAsync(CreateInAppNotificationRequest request, CancellationToken ct = default);
    Task<Result<InAppNotificationDto>> CreateInternalAsync(CreateInAppNotificationRequest request, CancellationToken ct = default);
    Task<Result> MarkAsReadAsync(Guid id, CancellationToken ct = default);
    Task<Result> MarkAllAsReadAsync(CancellationToken ct = default);
}

public sealed class CreateNotificationValidator : AbstractValidator<CreateInAppNotificationRequest>
{
    public CreateNotificationValidator()
    {
        RuleFor(x => x.Title).NotEmpty().MaximumLength(160);
        RuleFor(x => x.Message).NotEmpty().MaximumLength(600);
    }
}

public static class DependencyInjection
{
    public static IServiceCollection AddNotificationManagementApplication(this IServiceCollection services)
    {
        services.AddValidatorsFromAssembly(typeof(DependencyInjection).Assembly);
        return services;
    }
}
